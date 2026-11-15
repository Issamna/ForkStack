import contextlib
import ipaddress
import re
import socket
import threading
import time
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from recipe_scrapers import scrape_html

from utils.quantity import parse_servings

# Cap the fetched body so a huge/hostile page can't exhaust Lambda memory.
_MAX_HTML_BYTES = 3_000_000

# Whole-fetch budget across every redirect hop and the body read. requests'
# timeout is per socket operation, so without this a slow site could hold the
# Lambda past API Gateway's 29-second cap and the user would get a bare 504.
FETCH_DEADLINE_SECONDS = 20


class ImportFailed(Exception):
    """A URL import that can't go ahead, with the message to show the user.

    Kept free of FastAPI so the parser can be used outside a request; the
    route maps it to an HTTP response.
    """

    def __init__(self, status: int, detail: str, reason: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        # Short machine-readable outcome for logs ("blocked", "not_found", ...).
        self.reason = reason

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

# Units we recognise when splitting an ingredient line into quantity/unit/name.
MEASURE_UNITS = {
    "tsp", "teaspoon", "teaspoons",
    "tbsp", "tablespoon", "tablespoons",
    "cup", "cups",
    "oz", "ounce", "ounces",
    "lb", "lbs", "pound", "pounds",
    "g", "gram", "grams",
    "kg", "kilogram", "kilograms",
    "ml", "milliliter", "milliliters",
    "l", "liter", "liters", "litre", "litres",
    "pinch", "pinches", "dash", "dashes",
    "clove", "cloves", "can", "cans",
    "package", "packages", "pkg",
    "slice", "slices", "stick", "sticks",
    "quart", "quarts", "pint", "pints", "gallon", "gallons",
    "handful", "sprig", "sprigs", "stalk", "stalks",
    "head", "heads", "bunch", "bunches", "piece", "pieces",
}

_UNICODE_FRACTIONS = {
    "¼": "1/4", "½": "1/2", "¾": "3/4", "⅓": "1/3", "⅔": "2/3",
    "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5", "⅙": "1/6",
    "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
}

# Leading amount: mixed number (1 1/2), fraction (1/2), or decimal/range (1, 1.5, 1-2).
_QTY_RE = re.compile(
    r"^(\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*"
)


def _is_disallowed_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    # IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1) would otherwise dodge the IPv4
    # loopback/private checks, so unwrap it first.
    if getattr(ip, "ipv4_mapped", None) is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def assert_safe_url(url: str) -> str:
    """Reject URLs that could be used for SSRF and return a validated IP to pin.

    Validates the scheme and ensures every address the host resolves to is a
    public, routable IP. Returns one of those validated IPs so the caller can
    connect to it directly -- otherwise ``requests`` re-resolves the hostname
    and a low-TTL attacker DNS could rebind it to an internal address between
    this check and the request (TOCTOU).
    """
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ImportFailed(400, "Only http(s) URLs are allowed", "bad_url")

    host = parsed.hostname
    if not host:
        raise ImportFailed(400, "Invalid URL host", "bad_url")

    try:
        addr_infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        raise ImportFailed(400, "Could not resolve host", "dns")

    for info in addr_infos:
        if _is_disallowed_ip(info[4][0]):
            raise ImportFailed(
                400, "URL resolves to a disallowed address", "disallowed_address"
            )
    return addr_infos[0][4][0]


_dns_lock = threading.Lock()


@contextlib.contextmanager
def _pin_host(host: str, ip: str):
    """Force ``host`` to resolve to the already-validated ``ip`` for the
    duration of a request, closing the DNS-rebinding window. TLS SNI and cert
    validation still use ``host`` (only address resolution is pinned). The lock
    serializes the brief global patch; parse-url is low-throughput and Lambda
    runs one invocation per container, so this is not a bottleneck."""
    real_getaddrinfo = socket.getaddrinfo

    def pinned(h, *args, **kwargs):
        return real_getaddrinfo(ip if h == host else h, *args, **kwargs)

    with _dns_lock:
        socket.getaddrinfo = pinned
        try:
            yield
        finally:
            socket.getaddrinfo = real_getaddrinfo


def _too_slow() -> ImportFailed:
    return ImportFailed(504, "That site took too long to respond.", "timeout")


def _read_capped(resp, deadline: float) -> str:
    """Read the body up to _MAX_HTML_BYTES, rejecting non-HTML and oversized
    responses so parse-url can't be used to pull huge/binary files into memory."""
    ctype = resp.headers.get("Content-Type", "").lower()
    if ctype and "html" not in ctype and "text" not in ctype:
        raise ImportFailed(422, "That URL isn't a web page.", "not_html")

    chunks, total = [], 0
    for chunk in resp.iter_content(chunk_size=16384):
        total += len(chunk)
        if total > _MAX_HTML_BYTES:
            raise ImportFailed(422, "That page is too large to import.", "too_large")
        if time.monotonic() > deadline:
            raise _too_slow()
        chunks.append(chunk)
    return b"".join(chunks).decode(resp.encoding or "utf-8", errors="replace")


def _fetch_html(url: str, max_redirects: int = 4) -> str:
    """Fetch a page, validating every URL (including each redirect hop) so the
    SSRF guard can't be bypassed via a redirect to an internal address, and
    pinning each connection to the validated IP to prevent DNS rebinding.
    The whole fetch must finish within FETCH_DEADLINE_SECONDS."""
    deadline = time.monotonic() + FETCH_DEADLINE_SECONDS
    current = url
    for _ in range(max_redirects + 1):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise _too_slow()
        ip = assert_safe_url(current)
        host = urlparse(current).hostname
        try:
            with _pin_host(host, ip):
                resp = requests.get(
                    current,
                    headers={"User-Agent": USER_AGENT},
                    timeout=min(15, remaining),
                    allow_redirects=False,
                    stream=True,
                )
        except requests.Timeout:
            raise _too_slow()
        except requests.RequestException:
            raise ImportFailed(400, "Couldn't reach that site.", "unreachable")

        if resp.is_redirect and resp.headers.get("Location"):
            current = urljoin(current, resp.headers["Location"])
            continue

        if resp.status_code in (401, 403, 406, 429):
            raise ImportFailed(
                422,
                "This site blocked the automatic import. You may need to add the recipe manually.",
                "blocked",
            )
        if resp.status_code in (404, 410):
            raise ImportFailed(404, "That page couldn't be found.", "not_found")
        if resp.status_code >= 400:
            raise ImportFailed(
                502,
                f"The site returned an error (HTTP {resp.status_code}).",
                "site_error",
            )
        return _read_capped(resp, deadline)
    raise ImportFailed(400, "Too many redirects.", "redirects")


def parse_ingredient(text: str):
    """Best-effort split of a free-text ingredient into quantity/unit/name.

    Falls back to putting the whole string in ``name`` when it can't confidently
    identify an amount or unit -- a clean unparsed line beats a mangled one.
    """
    raw = text.strip()
    # Drop per-ingredient cost annotations like "($0.32)" and footnote markers
    # ("chili powder *") that some sites (e.g. Budget Bytes) put in the text.
    raw = re.sub(r"\s*\(\$[^)]*\)", "", raw)
    raw = re.sub(r"\s*\*+", "", raw).strip()
    normalized = raw
    for symbol, ascii_fraction in _UNICODE_FRACTIONS.items():
        normalized = normalized.replace(symbol, " " + ascii_fraction)
    normalized = re.sub(r"\s+", " ", normalized).strip()

    quantity = ""
    rest = normalized
    match = _QTY_RE.match(normalized)
    if match:
        quantity = re.sub(r"\s+", " ", match.group(1)).strip()
        rest = normalized[match.end():].strip()

    unit = ""
    head, _, tail = rest.partition(" ")
    if head and head.lower().strip(".") in MEASURE_UNITS:
        unit = head.lower().strip(".")
        rest = tail.strip()

    return {
        "name": rest if rest else raw,
        "quantity": quantity,
        "measurement_type": unit,
    }


def fetch(url: str) -> str:
    """Fetch a page's HTML with every SSRF protection in _fetch_html."""
    assert_safe_url(url)
    return _fetch_html(url)


def parse(html: str, url: str) -> dict:
    """Read a recipe out of a page's HTML. No network access.

    Primary path: recipe-scrapers in wild mode, which uses a site-specific
    scraper when available and otherwise reads schema.org/Recipe metadata
    (present on the large majority of recipe blogs). Falls back to a heuristic
    HTML scrape only when no structured recipe data exists. ``source`` says
    which path produced the result, so the UI can tell the user how much to
    trust it.
    """
    structured = _from_structured(html, url)
    if structured and structured["ingredients"]:
        return {**structured, "source": "structured"}

    fallback = bs4_scraper(html)
    if not fallback["ingredients"]:
        raise ImportFailed(422, "Couldn't find a recipe on that page.", "no_recipe")
    return {**fallback, "source": "heuristic"}


def recipe_scraper(url: str) -> dict:
    """Import a recipe from a URL: fetch, then parse."""
    return parse(fetch(url), url)


def _from_structured(html: str, url: str):
    try:
        scraper = scrape_html(html, org_url=url, wild_mode=True)
    except Exception:
        return None

    def safe(fn, default):
        try:
            return fn() or default
        except Exception:
            return default

    ingredients = safe(scraper.ingredients, [])
    if not ingredients:
        return None

    try:
        steps = scraper.instructions_list() or []
    except Exception:
        steps = [s for s in safe(scraper.instructions, "").split("\n") if s.strip()]

    servings = None
    try:
        servings = parse_servings(scraper.yields())
    except Exception:
        servings = None

    # Plenty of pages publish no timing at all, and some report it in odd units;
    # anything that isn't a sane positive number of minutes is dropped rather
    # than guessed at.
    total_time = None
    try:
        raw_time = scraper.total_time()
        if isinstance(raw_time, (int, float)) and 0 < raw_time <= 24 * 60:
            total_time = int(raw_time)
    except Exception:
        total_time = None

    return {
        "title": safe(scraper.title, "Untitled Recipe"),
        "servings": servings,
        "total_time": total_time,
        "ingredients": [parse_ingredient(i) for i in ingredients],
        "instructions": [
            {"step_number": i + 1, "text": step.strip()}
            for i, step in enumerate(steps)
            if step.strip()
        ],
    }


def bs4_scraper(html: str):
    """Last-resort heuristic scrape for pages with no structured recipe data."""
    soup = BeautifulSoup(html, "html.parser")

    # An ingredient line starts with an amount or a unit ("2 cups flour",
    # "pinch of salt"). Matching a unit word anywhere in the line let ordinary
    # sentences through ("A starter can be kept..."), turning articles into
    # recipes.
    def looks_like_ingredient(text: str) -> bool:
        split = parse_ingredient(text)
        return bool(split["quantity"] or split["measurement_type"])

    ingredients_raw = [
        text
        for text in (li.get_text(strip=True) for li in soup.select("li"))
        if text and looks_like_ingredient(text)
    ]

    instructions_raw = [
        p.get_text(strip=True) for p in soup.select("p") if len(p.text.strip()) > 50
    ]

    return {
        "title": soup.title.string.strip() if soup.title and soup.title.string else "Untitled Recipe",
        # The heuristic path has no reliable timing signal; the user fills it in.
        "total_time": None,
        "ingredients": [parse_ingredient(i) for i in ingredients_raw[:15]],
        "instructions": [
            {"step_number": i + 1, "text": step}
            for i, step in enumerate(instructions_raw[:10])
        ],
    }


_INGREDIENT_HEADINGS = re.compile(r"^(ingredients?|you will need|shopping list)\s*:?$", re.I)
_STEP_HEADINGS = re.compile(r"^(method|instructions?|directions?|steps?|preparation)\s*:?$", re.I)
_STEP_NUMBER = re.compile(r"^(step\s*)?\d+[.)]\s+", re.I)
_BULLET = re.compile(r"^[-*\u2022]\s*")


def parse_text(text: str) -> dict:
    """Split recipe text pasted by the user into title, ingredients and steps.

    The last-resort import: no page, just text copied from anywhere. Lines
    under an "Ingredients" heading are ingredients and lines under "Method"
    (or similar) are steps. Without headings, a line that starts with an
    amount or a unit is an ingredient and any other line of a sentence or
    more is a step. The first short line that is neither becomes the title.
    """
    lines = [_BULLET.sub("", line.strip()).strip() for line in text.splitlines()]
    lines = [line for line in lines if line]

    title, ingredients, steps = None, [], []
    section = None
    for line in lines:
        if _INGREDIENT_HEADINGS.match(line):
            section = "ingredients"
            continue
        if _STEP_HEADINGS.match(line):
            section = "steps"
            continue
        split = parse_ingredient(line)
        looks_like_ingredient = bool(split["quantity"] or split["measurement_type"])
        if section == "ingredients" or (section is None and looks_like_ingredient):
            ingredients.append(split)
        elif section == "steps" or len(line) > 40:
            steps.append(_STEP_NUMBER.sub("", line))
        elif title is None:
            title = line

    if not ingredients and not steps:
        raise ImportFailed(422, "Couldn't find ingredients or steps in that text.", "no_recipe")
    return {
        "title": title or "Untitled Recipe",
        "servings": None,
        "total_time": None,
        "ingredients": ingredients,
        "instructions": [
            {"step_number": i + 1, "text": step} for i, step in enumerate(steps)
        ],
        "source": "text",
    }
