import { Link } from "react-router-dom";
import { SignInButton, SignUpButton } from "../lib/auth";
import { appUrl } from "../lib/paths";

const base = import.meta.env.BASE_URL;

/** The minimal public header: wordmark, Sign in, Start free. */
export default function LandingHeader({
  showHowItWorks = false,
}: {
  showHowItWorks?: boolean;
}) {
  return (
    <header className="mx-auto flex h-[66px] max-w-[1240px] items-center justify-between px-5 sm:px-10">
      <Link to="/" className="flex items-center gap-2.5">
        <img
          src={`${base}assets/logo.png`}
          alt=""
          className="h-8 w-8 rounded-[7px]"
        />
        <span className="wordmark">ForkStack</span>
      </Link>
      <nav className="flex items-center gap-3 sm:gap-5">
        {showHowItWorks && (
          <a
            href="#how-it-works"
            className="hidden text-[14px] font-medium text-muted transition hover:text-primary sm:inline"
          >
            How it works
          </a>
        )}
        <SignInButton mode="modal" fallbackRedirectUrl={appUrl("/recipes")}>
          <button className="text-[14px] font-medium text-muted transition hover:text-primary">
            Sign in
          </button>
        </SignInButton>
        <SignUpButton mode="modal" fallbackRedirectUrl={appUrl("/recipes")}>
          <button className="pill-primary">Start free</button>
        </SignUpButton>
      </nav>
    </header>
  );
}
