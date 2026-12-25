import { AuthFrame } from "@/components/shared/auth-frame";

// Pages opened from an email. They work whether or not the user is signed in.
export default function AccountLayout({ children }) {
  return <AuthFrame>{children}</AuthFrame>;
}
