export interface LoginErrors { email?: string; password?: string }
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

/** Shared by the form (instant feedback) and the server (the real check). */
export function checkLogin(email: string, password: string): LoginErrors {
  const e = email.trim(); const out: LoginErrors = {};
  if (!e) out.email = "Enter your work email.";
  else if (e.length > 254 || !EMAIL.test(e)) out.email = "Enter a valid email, like name@company.com.";
  if (!password) out.password = "Enter your password.";
  return out;
}
