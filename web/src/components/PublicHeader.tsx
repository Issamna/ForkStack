import { Link } from "react-router-dom";
import { SignInButton, useAuth } from "../lib/auth";

const base = import.meta.env.BASE_URL;

/** The header on pages anyone can open: the name, and a way in. */
export default function PublicHeader() {
  const { isLoaded, isSignedIn } = useAuth();

  return (
    <header className="app-header no-print">
      <Link to="/" className="flex flex-shrink-0 items-center gap-2.5">
        <img
          src={`${base}assets/logo.png`}
          alt=""
          className="h-7 w-7 rounded-[7px]"
        />
        <span className="wordmark">ForkStack</span>
      </Link>
      <div className="ml-auto flex flex-shrink-0 items-center gap-2">
        {isLoaded &&
          (isSignedIn ? (
            <Link to="/recipes" className="pill-outline">
              My recipes
            </Link>
          ) : (
            <SignInButton mode="modal">
              <button className="pill-outline">Sign in</button>
            </SignInButton>
          ))}
      </div>
    </header>
  );
}
