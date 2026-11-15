import { Link } from "react-router-dom";

const base = import.meta.env.BASE_URL;

export default function LandingFooter() {
  return (
    <footer className="border-t border-line px-5 py-6 sm:px-10">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          <img
            src={`${base}assets/logo.png`}
            alt=""
            className="mt-0.5 h-6 w-6 rounded"
          />
          <div className="text-[13px] leading-[1.6] text-muted">
            <p>ForkStack. A personal project.</p>
            <p>
              Signed-in users can reach the owner through Report a problem on
              the Account page.
            </p>
          </div>
        </div>
        <nav className="flex gap-5 text-[13px] font-medium text-muted">
          <Link to="/discover" className="transition hover:text-primary">
            Browse public recipes
          </Link>
          <Link to="/privacy" className="transition hover:text-primary">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
