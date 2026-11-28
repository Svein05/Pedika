import { initializeApp } from "firebase/app";
import { validPassword } from "./password";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  validatePassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
export const authConfigured = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
);
export const auth = authConfigured
  ? getAuth(
      initializeApp({
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      }),
    )
  : null;
if (auth) auth.languageCode = 'es';
function requiredAuth() {
  if (!auth)
    throw new Error(
      "El acceso estará disponible cuando se configure Firebase. Puedes explorar la demostración.",
    );
  return auth;
}
export const googleLogin = () =>
  signInWithPopup(requiredAuth(), new GoogleAuthProvider());
export async function emailLogin(
  email: string,
  password: string,
  register: boolean,
) {
  if (register) {
    if (!validPassword(password))
      throw new Error("Completa los requisitos de la contraseña.");
    const policy = await validatePassword(requiredAuth(), password);
    if (!policy.isValid) throw new Error('La contraseña no cumple la política de seguridad. Revisa los caracteres y vuelve a intentarlo.');
    const result = await createUserWithEmailAndPassword(
      requiredAuth(),
      email,
      password,
    );
    await sendEmailVerification(result.user);
    return result;
  }
  return signInWithEmailAndPassword(requiredAuth(), email, password);
}
export const resetPassword = (email: string) =>
  sendPasswordResetEmail(requiredAuth(), email);
export const logout = () => signOut(requiredAuth());
export const observeAuth = (cb: (user: User | null) => void) =>
  auth ? onAuthStateChanged(auth, cb) : () => {};
export async function refreshVerification() {
  const user = requiredAuth().currentUser;
  if (user) {
    await user.reload();
    await user.getIdToken(true);
  }
}
export async function resendVerification() {
  const user = requiredAuth().currentUser;
  if (user) await sendEmailVerification(user);
}
export function authMessage(error: unknown) {
  if (error instanceof Error && error.name === "ZodError")
    return "Revisa los campos obligatorios, montos y fechas del formulario.";
  const code = (error as { code?: string })?.code;
  const messages: Record<string, string> = {
    "auth/invalid-credential": "Revisa tu correo y contraseña.",
    "auth/email-already-in-use":
      "Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.",
    "auth/popup-closed-by-user":
      "Se cerró la ventana de Google. Puedes volver a intentarlo.",
    "auth/weak-password": "Usa una contraseña de al menos 8 caracteres.",
    "auth/too-many-requests": "Hay demasiados intentos. Espera unos minutos.",
    "auth/network-request-failed": "Revisa tu conexión a internet.",
    "auth/account-exists-with-different-credential":
      "Este correo usa otro método de acceso. Ingresa con el método original.",
  };
  return (
    (code && messages[code]) ||
    (code
      ? "No se pudo completar el acceso. Inténtalo nuevamente."
      : error instanceof Error
        ? error.message
        : "No se pudo completar la operación.")
  );
}
