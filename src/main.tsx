import React, {
  useEffect,
  useState,
  useRef,
  lazy,
  Suspense,
  useCallback,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Check,
  ChevronRight,
  Users,
  ShoppingBag,
  Package,
  Table2,
  Wallet,
  LayoutDashboard,
  Plus,
  Search,
  X,
  LogOut,
  Menu,
  CheckCircle2,
  CalendarDays,
  Download,
  Flower2,
  ShieldCheck,
  CircleHelp,
  Minus,
  SlidersHorizontal,
} from "lucide-react";
import type { User } from "firebase/auth";
import {
  authConfigured,
  observeAuth,
  emailLogin,
  googleLogin,
  logout,
  resetPassword,
  authMessage,
  refreshVerification,
  resendVerification,
} from "./auth";
import { load, mutate, type Snapshot } from "./api";
import {
  balance,
  clientBalance,
  clp,
  today,
  overdue,
  invoiceBalance,
  type Command,
  type State,
  type Sale,
} from "./domain";
import "./styles.css";
import "./workflow.css";
import { CorrectionDialog, type Correction } from "./CorrectionDialog";
import { Select, PasswordField } from "./ui";
import { passwordRules, validPassword } from "./password";
import { CampaignOrders, OrderCard } from "./orders";
import { SheetDialog, type PlanillaHandle } from "./sheet-dialog";
const Planilla = lazy(() => import("./Planilla"));

type Page =
  "home" | "login" | "register" | "app" | "help" | "privacy" | "terms";
type Section =
  "Resumen" | "Clientes" | "Pedidos" | "Inventario" | "Finanzas" | "Planilla";
type NavigationGuard = (action: () => void) => void;
const icons = {
  Resumen: LayoutDashboard,
  Clientes: Users,
  Pedidos: ShoppingBag,
  Inventario: Package,
  Finanzas: Wallet,
  Planilla: Table2,
};
const uid = () => crypto.randomUUID();
const formatDate = (date: string) =>
  new Intl.DateTimeFormat("es-CL", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "America/Santiago",
  }).format(new Date(date.includes("T") ? date : `${date}T12:00:00-03:00`));
function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick}>
      <span className="brandmark">
        <Flower2 size={26} />
      </span>
      pedika<span className="brand-dot">.</span>
    </button>
  );
}
function Button({
  children,
  onClick,
  secondary = false,
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`button ${secondary ? "secondary" : ""}`}
    >
      {children}
    </button>
  );
}
function App() {
  const [page, setPage] = useState<Page>(
    (location.hash.slice(1) as Page) || "home",
  );
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!authConfigured);
  const navigationGuard = useRef<NavigationGuard | null>(null);
  const registerNavigationGuard = useCallback(
    (guard: NavigationGuard | null) => {
      navigationGuard.current = guard;
    },
    [],
  );
  useEffect(
    () =>
      observeAuth((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [],
  );
  useEffect(() => {
    const change = () => {
      const hash = location.hash,
        next = (hash.slice(1) as Page) || "home";
      if (navigationGuard.current && next !== "app") {
        history.replaceState(null, "", "#app");
        navigationGuard.current(() => {
          navigationGuard.current = null;
          history.replaceState(null, "", hash || location.pathname);
          setPage(next);
        });
      } else setPage(next);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const navigate = (p: Page) => {
    const go = () => {
      navigationGuard.current = null;
      location.hash = p === "home" ? "" : p;
      setPage(p);
      window.scrollTo(0, 0);
    };
    if (navigationGuard.current) navigationGuard.current(go);
    else go();
  };
  if (page === "app" && !authReady)
    return (
      <div className="loading" role="status">
        Preparando tu sesión…
      </div>
    );
  if (page === "app" && user)
    return (
      <Workspace
        onNavigationGuard={registerNavigationGuard}
        demo={false}
        user={user}
        home={() => navigate("home")}
        exit={async () => {
          await logout();
          navigate("home");
        }}
      />
    );
  return (
    <>
      <header className="public-header">
        <Brand onClick={() => navigate("home")} />
        <nav aria-label="Navegación principal">
          <a href="#home" onClick={() => navigate("home")}>
            Inicio
          </a>
          <a href="#help" onClick={() => navigate("help")}>
            Cómo funciona
          </a>
        </nav>
        <div className="header-actions">
          {user ? (
            <Button
              onClick={() => {
                navigate("app");
              }}
            >
              Entrar a mi negocio
            </Button>
          ) : (
            <>
              <button className="text-button" onClick={() => navigate("login")}>
                Iniciar sesión
              </button>
              <Button onClick={() => navigate("register")}>Crear cuenta</Button>
            </>
          )}
        </div>
      </header>
      {page === "home" ? (
        <Landing register={() => navigate("register")} />
      ) : page === "login" || page === "register" || page === "app" ? (
        <AuthPage register={page === "register"} navigate={navigate} />
      ) : (
        <InfoPage page={page} />
      )}
      <footer className="footer">
        <div>
          <Brand onClick={() => navigate("home")} />
          <p>
            Un lugar para organizar
            <br />
            el negocio que estás construyendo.
          </p>
          <small>Hecho para consultoras independientes.</small>
        </div>
        <div>
          <strong>Pedika</strong>
          <a href="#help">Cómo funciona y ayuda</a>
          <a href="#register">Crear una cuenta</a>
          <a
            href="https://github.com/Svein05/Pedika"
            target="_blank"
            rel="noreferrer"
          >
            Proyecto en GitHub
          </a>
        </div>
        <div>
          <strong>Información</strong>
          <a href="#privacy">Privacidad</a>
          <a href="#terms">Condiciones de uso</a>
          <span>Español · Chile · CLP</span>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Pedika</span>
          <span>Sin afiliación con las marcas de venta por catálogo.</span>
        </div>
      </footer>
    </>
  );
}
function Landing({ register }: { register: () => void }) {
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <h1>
            Tu negocio crece.
            <br />
            <em>Tu orden también.</em>
          </h1>
          <p>
            Clientes, pedidos y cobros en un solo lugar. Lleva tus campañas al
            día y ten claro quién te debe, qué entregar y cuánto has ganado.
          </p>
          <div className="hero-actions">
            <Button onClick={register}>Organizar mi negocio</Button>
          </div>
        </div>
        <div className="hero-preview">
          <div className="preview-window">
            <div className="preview-sidebar">
              <Flower2 />
              <LayoutDashboard />
              <Users />
              <ShoppingBag />
              <Package />
              <Wallet />
            </div>
            <div className="preview-main">
              <div className="preview-top">
                <span>Mi negocio</span>
                <span className="avatar">I</span>
              </div>
              <h2>Resumen</h2>
              <div className="preview-stats">
                <div>
                  <small>Por cobrar</small>
                  <strong>$42.980</strong>
                  <span>3 clientes pendientes</span>
                </div>
                <div>
                  <small>Por entregar</small>
                  <strong>5 pedidos</strong>
                </div>
              </div>
              <div className="preview-list">
                <strong>Próximas entregas</strong>
                <PreviewRow
                  name="Carolina Muñoz"
                  detail="Perfume floral · Ésika"
                  initials="CM"
                />
                <PreviewRow
                  name="Patricia Rojas"
                  detail="Labial hidratante · Avon"
                  initials="PR"
                />
                <div className="preview-campaign">
                  <CalendarDays size={20} />
                  <div>
                    <strong>Campaña 18 · Ésika</strong>
                    <small>Tus pedidos, agrupados por campaña</small>
                  </div>
                  <ChevronRight size={16} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="explanation">
        <div>
          <h2>
            Menos cuentas sueltas.
            <br />
            Más tiempo para vender.
          </h2>
        </div>
        <p>
          Desde un encargo de revista hasta un producto que ya tienes en casa.
          Pedika reúne cada venta, entrega y pago para que puedas seguir donde
          quedaste.
        </p>
        <div className="feature-columns">
          <article>
            <span className="feature-icon">
              <ShoppingBag />
            </span>
            <h3>De encargo a entrega</h3>
            <p>
              Agrupa pedidos por marca y campaña. Distingue lo que debes
              solicitar, recibir y entregar.
            </p>
          </article>
          <article>
            <span className="feature-icon">
              <Wallet />
            </span>
            <h3>Cada peso tiene su lugar</h3>
            <p>
              Registra pagos completos o cuotas. Consulta deudas de clientes y
              tus pagos pendientes a las marcas.
            </p>
          </article>
          <article>
            <span className="feature-icon">
              <Package />
            </span>
            <h3>Sabe qué tienes disponible</h3>
            <p>
              Controla las unidades en casa, sus tonos y presentaciones. Vende
              con el inventario a la vista.
            </p>
          </article>
        </div>
      </section>
      <section className="closing">
        <div>
          <h2>
            Tu próxima campaña,
            <br />
            con todo en orden.
          </h2>
          <p>Empieza por tu primer cliente. El resto, paso a paso.</p>
        </div>
        <Button onClick={register}>Crear mi cuenta gratuita</Button>
      </section>
    </main>
  );
}
function PreviewRow({
  name,
  detail,
  initials,
}: {
  name: string;
  detail: string;
  initials: string;
}) {
  return (
    <div className="preview-row">
      <span className="avatar pale">{initials}</span>
      <div>
        <strong>{name}</strong>
        <small>{detail}</small>
      </div>
      <span className="badge green">Listo</span>
    </div>
  );
}
function AuthPage({
  register,
  navigate,
}: {
  register: boolean;
  navigate: (p: Page) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => {
    setPassword("");
    setConfirmation("");
    setMessage("");
  }, [register]);
  async function run(fn: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      if (success) setMessage(success);
      else navigate("app");
    } catch (error) {
      setMessage(authMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const passwordsMatch = password.length > 0 && password === confirmation;
  return (
    <main className="auth-layout">
      <div className="auth-aside">
        <Flower2 size={48} />
        <h1>
          Un nuevo día.
          <br />
          Todo en orden.
        </h1>
        <p>Clientes, campañas y cuentas en tu propio espacio.</p>
      </div>
      <section className="auth-card">
        <h2>{register ? "Crea tu cuenta" : "Iniciar sesión"}</h2>
        {!authConfigured && (
          <div className="auth-unavailable">Acceso en preparación.</div>
        )}
        <Button
          secondary
          disabled={busy || !authConfigured}
          onClick={() => void run(googleLogin)}
        >
          <img
            className="google-g"
            src="/brand/google-g.png"
            alt=""
            width="20"
            height="20"
            aria-hidden="true"
          />
          Continuar con Google
        </Button>
        <div className="separator">o con tu correo</div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (register && (!validPassword(password) || !passwordsMatch)) {
              setMessage(
                "Revisa los requisitos y la confirmación de contraseña.",
              );
              return;
            }
            const f = new FormData(event.currentTarget);
            void run(() =>
              emailLogin(String(f.get("email")), password, register),
            );
          }}
        >
          <Field
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
          />
          <PasswordField
            key={register ? "register-password" : "login-password"}
            label="Contraseña"
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby={register ? "password-requirements" : undefined}
          />
          {register && (
            <>
              <ul id="password-requirements" className="password-requirements">
                {passwordRules.map((rule) => (
                  <li
                    key={rule.label}
                    className={rule.test(password) ? "met" : ""}
                  >
                    <span aria-hidden="true">
                      {rule.test(password) ? (
                        <Check size={13} />
                      ) : (
                        <span className="requirement-dot" />
                      )}
                    </span>
                    <span>{rule.label}</span>
                    <span className="sr-only">
                      {rule.test(password) ? ": cumplido" : ": pendiente"}
                    </span>
                  </li>
                ))}
              </ul>
              <PasswordField
                label="Confirmar contraseña"
                name="confirmation"
                autoComplete="new-password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                aria-invalid={Boolean(confirmation) && !passwordsMatch}
                aria-describedby="password-match"
              />
              {confirmation && (
                <p
                  id="password-match"
                  className={
                    passwordsMatch ? "password-match met" : "password-match"
                  }
                  aria-live="polite"
                >
                  {passwordsMatch ? <Check size={14} /> : null}
                  {passwordsMatch
                    ? "Las contraseñas coinciden"
                    : "Las contraseñas no coinciden"}
                </p>
              )}
              <small>
                Al crear tu cuenta aceptas las{" "}
                <a href="#terms">condiciones de uso</a> y la{" "}
                <a href="#privacy">política de privacidad</a>.
              </small>
            </>
          )}
          <Button
            type="submit"
            disabled={
              busy ||
              !authConfigured ||
              (register && (!validPassword(password) || !passwordsMatch))
            }
          >
            {busy
              ? "Un momento…"
              : register
                ? "Crear cuenta"
                : "Iniciar sesión"}
          </Button>
          {!register && (
            <button
              type="button"
              className="text-button"
              disabled={busy || !authConfigured}
              onClick={(event) => {
                const email = String(
                  new FormData(event.currentTarget.form!).get("email") || "",
                );
                if (!email) {
                  setMessage("Escribe tu correo para recuperar la contraseña.");
                  return;
                }
                void run(
                  () => resetPassword(email),
                  "Si existe una cuenta con ese correo, recibirás instrucciones para recuperarla.",
                );
              }}
            >
              Olvidé mi contraseña
            </button>
          )}
        </form>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        <p className="auth-switch">
          {register ? "¿Ya tienes cuenta?" : "¿Primera vez aquí?"}{" "}
          <button
            className="inline-link"
            onClick={() => navigate(register ? "login" : "register")}
          >
            {register ? "Iniciar sesión" : "Crear cuenta"}
          </button>
        </p>
      </section>
    </main>
  );
}
function Field({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input required {...props} />
    </label>
  );
}

function InfoPage({ page }: { page: Page }) {
  return (
    <main className="info-page">
      <h1>
        {page === "privacy"
          ? "Tus datos en Pedika"
          : page === "terms"
            ? "Condiciones de uso"
            : "De tu primera venta a tu próxima campaña"}
      </h1>
      {page === "privacy" ? (
        <>
          <p>
            Pedika utiliza Firebase Authentication para identificar tu cuenta y
            Cloudflare para alojar la aplicación y guardar tus registros. Cada
            cuenta accede a su propio negocio.
          </p>
          <h2>Qué información guardas</h2>
          <p>
            Tu nombre y los datos de clientes, productos, ventas, pagos y
            campañas que registres. No ingreses datos bancarios, tarjetas ni
            información sensible en las notas.
          </p>
          <h2>Tu control</h2>
          <p>
            Puedes exportar tus registros desde el resumen de tu negocio. No
            compartas tu cuenta.
          </p>
          <p>
            Antes de abrir el registro al público, el responsable del proyecto
            debe publicar su identificación y un canal para solicitudes de
            acceso y eliminación de datos.
          </p>
        </>
      ) : page === "terms" ? (
        <>
          <p>
            Pedika es una herramienta de organización para consultoras
            independientes. Sus cálculos ayudan a llevar registros y no
            sustituyen documentos tributarios ni asesoría contable.
          </p>
          <p>
            El uso inicial es gratuito y está sujeto a las cuotas y
            disponibilidad de los proveedores. No incluye cobros de dinero,
            envío automático de mensajes ni integración oficial con marcas.
          </p>
          <p>
            Revisa los montos que ingresas, conserva copias de tus registros y
            registra únicamente información que tengas autorización para tratar.
          </p>
          <p>
            Esta es una versión inicial. El registro público requiere completar
            la información del responsable y validar los servicios reales antes
            de su apertura.
          </p>
        </>
      ) : (
        <>
          <h2>Prepara tu negocio</h2>
          <p>
            Crea tu cuenta, registra un cliente y agrega tus productos con
            marca, variante, precio y costo. Si ya tienes unidades en casa,
            anota el stock inicial.
          </p>
          <h2>Registra una venta</h2>
          <p>
            Selecciona el cliente y los productos. Puedes combinar unidades de
            casa y encargos de campaña. El inventario se descuenta al registrar
            la venta; las cancelaciones restituyen las unidades de casa.
          </p>
          <h2>Cobra con claridad</h2>
          <p>
            Usa pago completo, pendiente o cuotas. Los abonos se aplican a las
            pedidos correspondientes. El resumen distingue margen estimado y
            movimientos de dinero.
          </p>
          <h2>Organiza campañas y entregas</h2>
          <p>
            Crea una campaña por marca. Avanza los pedidos de solicitado a
            recibido y entregado. Registra la factura real de la marca y sus
            pagos en Finanzas.
          </p>
          <h2>Corrige sin perder el historial</h2>
          <p>
            Revierte un pago incorrecto y vuelve a registrarlo. Para cancelar
            una venta pagada, primero gestiona la devolución real y revierte sus
            pagos. Las devoluciones parciales y el funcionamiento sin conexión
            quedan para una siguiente versión.
          </p>
        </>
      )}
    </main>
  );
}

type Modal =
  | "editClient"
  | "client"
  | "product"
  | "campaign"
  | "sale"
  | "invoice"
  | "supplierPayment"
  | "stock"
  | "profile"
  | null;
function Workspace({
  onNavigationGuard,
  demo,
  user,
  home,
  exit,
}: {
  onNavigationGuard: (guard: NavigationGuard | null) => void;
  demo: boolean;
  user: User | null;
  home: () => void;
  exit: () => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [section, setSection] = useState<Section>("Resumen");
  const [sheetDirty, setSheetDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const sheetRef = useRef<PlanillaHandle>(null);
  useEffect(() => {
    onNavigationGuard(
      section === "Planilla" && sheetDirty
        ? (action) => setPendingLeave(() => action)
        : null,
    );
    return () => onNavigationGuard(null);
  }, [section, sheetDirty, onNavigationGuard]);
  function guardLeave(action: () => void) {
    if (section === "Planilla" && sheetDirty) setPendingLeave(() => action);
    else action();
  }
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState<string | null>(null);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [selectedCampaign, setSelectedCampaign] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [verified, setVerified] = useState(user?.emailVerified || false);
  const allowed = demo || verified;
  useEffect(() => {
    if (!allowed) return;
    load(demo)
      .then(setSnapshot)
      .catch((e) => setMessage(authMessage(e)));
  }, [demo, allowed]);
  async function save(command: Command, closeAfter = true) {
    if (!snapshot) return;
    setBusy(true);
    setMessage("");
    try {
      const next = await mutate(demo, snapshot, command);
      setSnapshot(next);
      if (closeAfter) setModal(null);
      setMessage("");
    } catch (e) {
      setMessage(authMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  function action(command: Command) {
    void save(command).catch(() => {});
  }
  function reverse(
    type: "reversePayment" | "reverseSupplierPayment" | "cancel",
    id: string,
  ) {
    setCorrection({ type, id });
  }
  const s = snapshot?.state;
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const changeSection = (v: Section) => {
    setSection(v);
    setSelectedClient(null);
    setSelectedCampaign(null);
    setSearch("");
    setMobileNav(false);
  };
  return (
    <div className="workspace">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <Brand onClick={() => guardLeave(home)} />
        <div className="business-chip">
          <div>
            <strong>{s?.name || "Mi negocio"}</strong>
            {demo && <small className="demo-indicator">Demo</small>}
          </div>
        </div>
        <nav aria-label="Mi negocio">
          {(Object.keys(icons) as Section[]).map((item) => {
            const Icon = icons[item];
            return (
              <button
                key={item}
                className={section === item ? "active" : ""}
                onClick={() => {
                  if (item !== section) guardLeave(() => changeSection(item));
                }}
              >
                <Icon size={19} />
                {item}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => guardLeave(() => setModal("profile"))}>
            <SlidersHorizontal size={18} /> Mi perfil
          </button>
          <a
            href="#help"
            onClick={(e) => {
              e.preventDefault();
              guardLeave(() => {
                location.hash = "help";
              });
            }}
          >
            <CircleHelp size={18} /> Ayuda
          </a>
          <button
            onClick={() =>
              guardLeave(
                () => void exit().catch((e) => setMessage(authMessage(e))),
              )
            }
          >
            <LogOut size={18} />
            {demo ? "Salir de la demo" : "Cerrar sesión"}
          </button>
          <small>Pedika · Un negocio en orden</small>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <button
            className="mobile-menu icon-button"
            aria-label="Abrir navegación"
            aria-expanded={mobileNav}
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu />
          </button>
          <span className="mobile-workspace-title">Pedika</span>
          <span className="header-date">{formatDate(today())}</span>
        </header>

        <main className="workspace-main">
          {message && (
            <div role="status" className="notice dismissible">
              <span>{message}</span>
              <button
                className="icon-button"
                aria-label="Cerrar aviso"
                onClick={() => setMessage("")}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {!allowed ? (
            <section className="panel">
              <h1>Confirma tu correo</h1>
              <p>
                Revisa tu bandeja de entrada para activar el acceso a tu
                negocio.
              </p>
              <div className="button-row">
                <Button
                  onClick={async () => {
                    try {
                      await refreshVerification();
                      setVerified(user?.emailVerified || false);
                    } catch (e) {
                      setMessage(authMessage(e));
                    }
                  }}
                >
                  Ya confirmé mi correo
                </Button>
                <Button
                  secondary
                  onClick={() =>
                    void resendVerification()
                      .then(() => setMessage("Correo de verificación enviado."))
                      .catch((e) => setMessage(authMessage(e)))
                  }
                >
                  Reenviar correo
                </Button>
              </div>
            </section>
          ) : !s ? (
            <section className="panel">
              <p>Cargando tu negocio…</p>
              <Button
                secondary
                onClick={() =>
                  void load(demo)
                    .then(setSnapshot)
                    .catch((e) => setMessage(authMessage(e)))
                }
              >
                Reintentar
              </Button>
            </section>
          ) : (
            <>
              <div className="page-heading">
                <h1>
                  {section === "Resumen"
                    ? "Resumen"
                    : section === "Pedidos" && selectedCampaign
                      ? s.campaigns.find((c) => c.id === selectedCampaign)
                          ?.name || "Campaña"
                      : section}
                </h1>
                <div className="button-row">
                  {section === "Planilla" ||
                  (section === "Pedidos" && selectedCampaign) ? null : (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        if (section === "Pedidos") setSelectedCampaign(null);
                        setModal(
                          section === "Clientes"
                            ? "client"
                            : section === "Inventario"
                              ? "product"
                              : section === "Finanzas"
                                ? "invoice"
                                : section === "Pedidos"
                                  ? "campaign"
                                  : "sale",
                        );
                      }}
                    >
                      <Plus size={18} />
                      {section === "Clientes"
                        ? "Nuevo cliente"
                        : section === "Inventario"
                          ? "Agregar producto"
                          : section === "Finanzas"
                            ? "Registrar factura"
                            : section === "Pedidos"
                              ? "Nueva campaña"
                              : "Nuevo pedido"}
                    </Button>
                  )}
                </div>
              </div>
              {section === "Planilla" && snapshot && (
                <Suspense fallback={<p role="status">Abriendo planilla…</p>}>
                  <Planilla
                    ref={sheetRef}
                    snapshot={snapshot}
                    demo={demo}
                    onSnapshot={setSnapshot}
                    onDirtyChange={setSheetDirty}
                  />
                </Suspense>
              )}
              {section === "Resumen" && (
                <>
                  <div className="stats-grid">
                    <Stat
                      label="Por cobrar a clientes"
                      value={clp(
                        s.sales.reduce((n, v) => n + balance(s, v), 0),
                      )}
                      detail={`${s.clients.filter((c) => clientBalance(s, c.id) > 0).length} clientes con saldo pendiente`}
                      icon={<Wallet />}
                    />
                    <Stat
                      label="Pedidos por entregar"
                      value={String(
                        s.sales.filter(
                          (v) =>
                            v.status !== "Entregado" &&
                            v.status !== "Cancelado",
                        ).length,
                      )}
                      detail="Solicitados o recibidos"
                      icon={<ShoppingBag />}
                    />
                    <Stat
                      label="Por pagar a marcas"
                      value={clp(
                        s.invoices.reduce(
                          (n, i) => n + invoiceBalance(s, i),
                          0,
                        ),
                      )}
                      detail="Saldo de facturas registradas"
                      icon={<CalendarDays />}
                    />
                  </div>
                  {!s.clients.length && (
                    <div className="onboarding">
                      <Flower2 size={30} />
                      <div>
                        <h2>Empieza con tu primer cliente</h2>
                        <p>
                          Luego agrega productos y registra tu primera venta.
                        </p>
                      </div>
                      <Button secondary onClick={() => setModal("client")}>
                        Agregar cliente
                      </Button>
                    </div>
                  )}
                  <div className="dashboard-columns">
                    <section className="panel">
                      <PanelHeading
                        title="Cobros pendientes"
                        action="Ver clientes"
                        onClick={() => changeSection("Clientes")}
                      />
                      {s.clients
                        .filter((c) => clientBalance(s, c.id) > 0)
                        .slice(0, 5)
                        .map((c) => (
                          <button
                            className="data-row clickable"
                            key={c.id}
                            onClick={() => {
                              changeSection("Clientes");
                              setSelectedClient(c.id);
                            }}
                          >
                            <span className="avatar pale">
                              {c.name
                                .split(" ")
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            <div>
                              <strong>{c.name}</strong>
                              <small>
                                {s.sales.some(
                                  (v) =>
                                    v.clientId === c.id && overdue(s, v) > 0,
                                )
                                  ? "Tiene cuotas vencidas"
                                  : "Saldo pendiente"}
                              </small>
                            </div>
                            <strong>{clp(clientBalance(s, c.id))}</strong>
                            <ChevronRight size={16} />
                          </button>
                        ))}
                      {!s.clients.some((c) => clientBalance(s, c.id) > 0) && (
                        <Empty text="Tus cuentas están al día. Aquí aparecerán los clientes con saldo pendiente." />
                      )}
                    </section>
                    <section className="panel">
                      <PanelHeading
                        title="Próximas entregas"
                        action="Ver pedidos"
                        onClick={() => changeSection("Pedidos")}
                      />
                      {s.sales
                        .filter((v) => v.status === "Recibido")
                        .slice(0, 4)
                        .map((v) => (
                          <div className="data-row" key={v.id}>
                            <span className="row-icon">
                              <ShoppingBag size={19} />
                            </span>
                            <div>
                              <strong>
                                {
                                  s.clients.find((c) => c.id === v.clientId)
                                    ?.name
                                }
                              </strong>
                              <small>
                                {v.lines.map((l) => l.name).join(", ")}
                              </small>
                            </div>
                            <button
                              className="inline-link"
                              disabled={busy}
                              onClick={() =>
                                action({
                                  type: "status",
                                  saleId: v.id,
                                  status: "Entregado",
                                })
                              }
                            >
                              Entregado
                            </button>
                          </div>
                        ))}
                      {!s.sales.some((v) => v.status === "Recibido") && (
                        <Empty text="Sin entregas listas. Marca tus pedidos como recibidos cuando lleguen." />
                      )}
                    </section>
                  </div>
                  <section className="panel activity">
                    <PanelHeading
                      title="Actividad reciente"
                      action="Exportar mis datos"
                      onClick={() => download(s)}
                    />
                    {s.events
                      .slice(-5)
                      .reverse()
                      .map((event) => (
                        <div className="activity-row" key={event.id}>
                          <CheckCircle2 size={16} />
                          <span>{event.description}</span>
                          <small>{formatDate(event.date)}</small>
                        </div>
                      ))}
                    {!s.events.length && (
                      <Empty text="Aquí podrás revisar los movimientos de tu negocio." />
                    )}
                  </section>
                </>
              )}
              {section !== "Resumen" && section !== "Planilla" && (
                <div className="toolbar">
                  <label className="search">
                    <Search size={18} />
                    <input
                      aria-label={`Buscar en ${section}`}
                      placeholder={
                        section === "Clientes"
                          ? "Buscar por nombre o teléfono"
                          : "Buscar por nombre o marca"
                      }
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <span className="muted">
                    {section === "Clientes"
                      ? `${s.clients.length} clientes`
                      : section === "Inventario"
                        ? `${s.products.length} productos`
                        : "Tus registros"}
                  </span>
                </div>
              )}
              {section === "Clientes" && (
                <>
                  <section className="panel table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Teléfono</th>
                          <th>Por cobrar</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {s.clients
                          .filter((c) => matches(c.name + c.phone))
                          .map((c) => (
                            <tr key={c.id}>
                              <td>
                                <strong>{c.name}</strong>
                              </td>
                              <td>{c.phone || "Sin teléfono"}</td>
                              <td>
                                <span
                                  className={`badge ${clientBalance(s, c.id) ? "plum" : "green"}`}
                                >
                                  {clp(clientBalance(s, c.id))}
                                </span>
                              </td>
                              <td>
                                <button
                                  className="inline-link"
                                  onClick={() => setSelectedClient(c.id)}
                                >
                                  Ver detalle
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {!s.clients.filter((c) => matches(c.name + c.phone))
                      .length && (
                      <Empty text="No hay clientes que mostrar. Agrega un cliente o cambia la búsqueda." />
                    )}
                  </section>
                  {selectedClient && (
                    <section className="panel client-detail">
                      <PanelHeading
                        title={
                          s.clients.find((c) => c.id === selectedClient)
                            ?.name || "Cliente"
                        }
                        action="Cerrar detalle"
                        onClick={() => setSelectedClient(null)}
                      />
                      <p>
                        {s.clients.find((c) => c.id === selectedClient)
                          ?.notes || "Sin notas adicionales."}
                      </p>
                      <div className="button-row">
                        <Button
                          secondary
                          onClick={() => setModal("editClient")}
                        >
                          Editar cliente
                        </Button>
                        <Whatsapp s={s} clientId={selectedClient} />
                      </div>
                      <h3>Pedidos</h3>
                      {s.sales
                        .filter((v) => v.clientId === selectedClient)
                        .map((v) => (
                          <OrderCard
                            key={v.id}
                            sale={v}
                            s={s}
                            busy={busy}
                            save={save}
                            cancel={() => reverse("cancel", v.id)}
                            reverse={(id) => reverse("reversePayment", id)}
                          />
                        ))}
                      <h3>Historial de pagos</h3>
                      {s.payments
                        .filter((p) => p.clientId === selectedClient)
                        .map((p) => (
                          <div className="data-row" key={p.id}>
                            <div>
                              <strong>
                                {clp(p.amount)}{" "}
                                {p.reversed ? "· Revertido" : ""}
                              </strong>
                              <small>
                                {formatDate(p.date)} · {p.method} ·{" "}
                                {p.allocations.length} venta(s)
                              </small>
                            </div>
                            {!p.reversed && (
                              <button
                                className="inline-link danger"
                                disabled={busy}
                                onClick={() => reverse("reversePayment", p.id)}
                              >
                                Revertir
                              </button>
                            )}
                          </div>
                        ))}
                    </section>
                  )}
                </>
              )}
              {section === "Inventario" && (
                <>
                  <section className="panel table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th>Marca</th>
                          <th>Costo</th>
                          <th>Precio</th>
                          <th>En casa</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {s.products
                          .filter((p) => matches(p.name + p.brand + p.variant))
                          .map((p) => (
                            <tr key={p.id}>
                              <td>
                                <strong>{p.name}</strong>
                                <small>{p.variant || "Sin variante"}</small>
                              </td>
                              <td>{p.brand}</td>
                              <td>{clp(p.cost)}</td>
                              <td>{clp(p.price)}</td>
                              <td>
                                <span
                                  className={`badge ${p.stock ? "green" : "plum"}`}
                                >
                                  {p.stock} unidades
                                </span>
                              </td>
                              <td>
                                <button
                                  className="inline-link"
                                  onClick={() => setModal("stock")}
                                >
                                  Ajustar stock
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {!s.products.filter((p) =>
                      matches(p.name + p.brand + p.variant),
                    ).length && (
                      <Empty text="Agrega tus productos, incluso los que solo vendes por encargo, con stock inicial cero." />
                    )}
                  </section>
                </>
              )}
              {section === "Pedidos" && (
                <CampaignOrders
                  s={s}
                  busy={busy}
                  search={search}
                  selected={selectedCampaign}
                  select={setSelectedCampaign}
                  newOrder={() => setModal("sale")}
                  save={save}
                  renderOrder={(sale) => (
                    <OrderCard
                      key={sale.id}
                      sale={sale}
                      s={s}
                      busy={busy}
                      save={save}
                      cancel={() => reverse("cancel", sale.id)}
                      reverse={(id) => reverse("reversePayment", id)}
                    />
                  )}
                />
              )}
              {section === "Finanzas" && (
                <>
                  <div className="stats-grid">
                    <Stat
                      label="Cobrado a clientes"
                      value={clp(
                        s.payments
                          .filter((p) => !p.reversed)
                          .reduce((n, p) => n + p.amount, 0),
                      )}
                      detail="Pagos registrados, de todo el historial"
                      icon={<Wallet />}
                    />
                    <Stat
                      label="Pagado a marcas"
                      value={clp(
                        s.supplierPayments
                          .filter((p) => !p.reversed)
                          .reduce((n, p) => n + p.amount, 0),
                      )}
                      detail="Pagos registrados, de todo el historial"
                      icon={<ShoppingBag />}
                    />
                    <Stat
                      label="Margen estimado"
                      value={clp(
                        s.sales
                          .filter((v) => v.status !== "Cancelado")
                          .flatMap((v) => v.lines)
                          .reduce(
                            (n, l) => n + (l.price - l.cost) * l.quantity,
                            0,
                          ),
                      )}
                      detail="Ventas menos costo; excluye cargos y gastos"
                      icon={<Package />}
                    />
                  </div>
                  <div className="section-title">
                    <h2>Facturas de marcas</h2>
                    <Button
                      secondary
                      onClick={() => setModal("supplierPayment")}
                    >
                      Registrar pago a marca
                    </Button>
                  </div>
                  <section className="panel">
                    {s.invoices
                      .filter((i) => {
                        const c = s.campaigns.find(
                          (c) => c.id === i.campaignId,
                        );
                        return matches(`${c?.brand} ${c?.name}`);
                      })
                      .map((i) => {
                        const campaign = s.campaigns.find(
                          (c) => c.id === i.campaignId,
                        );
                        return (
                          <div className="data-row" key={i.id}>
                            <CalendarDays size={20} />
                            <div>
                              <strong>
                                {campaign?.brand} · {campaign?.name}
                              </strong>
                              <small>
                                Vence {formatDate(i.due)} · Total{" "}
                                {clp(i.amount)}
                              </small>
                              <small>{i.notes}</small>
                            </div>
                            <span
                              className={`badge ${invoiceBalance(s, i) ? "plum" : "green"}`}
                            >
                              {clp(invoiceBalance(s, i))} pendiente
                            </span>
                          </div>
                        );
                      })}
                    {!s.invoices.length && (
                      <Empty text="Registra la factura real de cada campaña, incluidos sus cargos y ajustes." />
                    )}
                  </section>
                  <h2 className="section-spacer">Pagos a marcas</h2>
                  <section className="panel">
                    {s.supplierPayments.map((p) => {
                      const invoice = s.invoices.find(
                        (i) => i.id === p.invoiceId,
                      );
                      const campaign = s.campaigns.find(
                        (c) => c.id === invoice?.campaignId,
                      );
                      return (
                        <div className="data-row" key={p.id}>
                          <div>
                            <strong>
                              {campaign?.brand} · {clp(p.amount)}{" "}
                              {p.reversed ? "· Revertido" : ""}
                            </strong>
                            <small>{formatDate(p.date)}</small>
                          </div>
                          {!p.reversed && (
                            <button
                              className="inline-link danger"
                              disabled={busy}
                              onClick={() =>
                                reverse("reverseSupplierPayment", p.id)
                              }
                            >
                              Revertir
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {!s.supplierPayments.length && (
                      <Empty text="Los pagos a tus marcas aparecerán aquí." />
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </main>
        <div className="workspace-footer">
          Pedika · Tu negocio en orden{" "}
          <a
            href="#privacy"
            onClick={(e) => {
              e.preventDefault();
              guardLeave(() => {
                location.hash = "privacy";
              });
            }}
          >
            Privacidad
          </a>
        </div>
      </div>
      {pendingLeave && (
        <SheetDialog
          title="Tienes cambios sin guardar"
          close={() => setPendingLeave(null)}
        >
          <p>Elige qué hacer con las ediciones pendientes de la planilla.</p>
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => setPendingLeave(null)}
            >
              Seguir editando
            </button>
            <button
              className="button secondary"
              onClick={() => {
                const go = pendingLeave;
                if (!sheetRef.current?.discard()) return;
                setSheetDirty(false);
                setPendingLeave(null);
                onNavigationGuard(null);
                go();
              }}
            >
              Descartar y salir
            </button>
            <button
              className="button"
              onClick={() => {
                const go = pendingLeave;
                setPendingLeave(null);
                sheetRef.current?.reviewSave(() => {
                  onNavigationGuard(null);
                  go();
                });
              }}
            >
              Guardar y salir
            </button>
          </div>
        </SheetDialog>
      )}
      {correction && (
        <CorrectionDialog
          correction={correction}
          busy={busy}
          close={() => {
            if (!busy) setCorrection(null);
          }}
          save={save}
        />
      )}
      {modal && s && (
        <ModalForm
          kind={modal}
          s={s}
          selectedClient={selectedClient}
          campaignId={selectedCampaign}
          saveInline={(command) => save(command, false)}
          busy={busy}
          close={() => {
            if (!busy) setModal(null);
          }}
          save={save}
        />
      )}
    </div>
  );
}
function Stat({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
}) {
  return (
    <article className="stat">
      <div>
        <span>{label}</span>
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
function PanelHeading({
  title,
  action,
  onClick,
}: {
  title: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="panel-heading">
      <h2>{title}</h2>
      <button className="inline-link" onClick={onClick}>
        {action}
      </button>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
function Whatsapp({ s, clientId }: { s: State; clientId: string }) {
  const client = s.clients.find((c) => c.id === clientId)!;
  const phone = client.phone.replace(/\D/g, "");
  if (phone.length < 8)
    return (
      <span className="muted">
        Agrega un teléfono con código de país para usar WhatsApp.
      </span>
    );
  const message = `Hola ${client.name}, te comparto el saldo pendiente de tus compras: ${clp(clientBalance(s, clientId))}. ¡Gracias!`;
  return (
    <a
      className="button secondary"
      target="_blank"
      rel="noreferrer"
      href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`}
    >
      Preparar WhatsApp
    </a>
  );
}

function download(s: State) {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { version: 1, exportedAt: new Date().toISOString(), state: s },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `pedika-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ModalForm({
  kind,
  s,
  selectedClient,
  campaignId,
  saveInline,
  busy,
  close,
  save,
}: {
  kind: Exclude<Modal, null>;
  s: State;
  selectedClient: string | null;
  campaignId?: string | null;
  saveInline?: (command: Command) => Promise<void>;
  busy: boolean;
  close: () => void;
  save: (c: Command) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const title = {
    client: "Nuevo cliente",
    editClient: "Editar cliente",
    product: "Agregar producto",
    campaign: "Nueva campaña",
    sale: "Nuevo pedido",
    invoice: "Registrar factura",
    supplierPayment: "Pago a marca",
    stock: "Ajustar inventario",
    profile: "Mi perfil",
  }[kind];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (key: string) => String(f.get(key) || "");
    const num = (key: string) => Number(str(key));
    let command: Command;
    switch (kind) {
      case "editClient":
      case "client":
        command = {
          type: "client",
          client: {
            id:
              kind === "editClient" && selectedClient ? selectedClient : uid(),
            name: str("name"),
            phone: str("phone"),
            notes: str("notes"),
          },
        };
        break;
      case "product":
        command = {
          type: "product",
          product: {
            id: uid(),
            name: str("name"),
            brand: str("brand"),
            variant: str("variant"),
            price: num("price"),
            cost: num("cost"),
            stock: num("stock"),
          },
        };
        break;
      case "campaign":
        command = {
          type: "campaign",
          campaign: {
            id: uid(),
            brand: str("brand"),
            name: str("name"),
            due: str("due"),
          },
        };
        break;
      case "profile":
        command = { type: "profile", name: str("name") };
        break;
      case "invoice":
        command = {
          type: "invoice",
          id: uid(),
          campaignId: str("campaignId"),
          amount: num("amount"),
          due: str("due"),
          notes: str("notes"),
        };
        break;
      case "supplierPayment":
        command = {
          type: "supplierPayment",
          id: uid(),
          invoiceId: str("invoiceId"),
          amount: num("amount"),
          date: str("date"),
        };
        break;
      case "stock":
        command = {
          type: "stock",
          productId: str("productId"),
          quantity: num("quantity"),
          reason: str("reason"),
        };
        break;
      default:
        return;
    }
    try {
      await save(command);
    } catch (e) {
      setError(authMessage(e));
    }
  }
  const content = (
    <>
      {(kind === "client" || kind === "editClient") && (
        <>
          <Field
            label="Nombre del cliente"
            name="name"
            maxLength={160}
            defaultValue={
              kind === "editClient"
                ? s.clients.find((c) => c.id === selectedClient)?.name
                : ""
            }
          />
          <Field
            label="WhatsApp (código de país y número)"
            name="phone"
            type="tel"
            placeholder="56912345678"
            required={false}
            maxLength={30}
            defaultValue={
              kind === "editClient"
                ? s.clients.find((c) => c.id === selectedClient)?.phone
                : ""
            }
          />
          <label className="field">
            Notas
            <textarea
              name="notes"
              maxLength={2000}
              defaultValue={
                kind === "editClient"
                  ? s.clients.find((c) => c.id === selectedClient)?.notes
                  : ""
              }
            />
          </label>
        </>
      )}
      {kind === "profile" && (
        <Field
          label="Tu nombre"
          name="name"
          defaultValue={s.name}
          maxLength={160}
        />
      )}
      {kind === "product" && (
        <>
          <Field label="Nombre del producto" name="name" maxLength={160} />
          <div className="form-grid">
            <Field label="Marca" name="brand" list="brands" maxLength={160} />
            <Field
              label="Variante / tono / tamaño"
              name="variant"
              required={false}
              maxLength={100}
            />
            <Field
              label="Precio de venta (CLP)"
              name="price"
              type="number"
              min="0"
              max="1000000000"
              step="1"
            />
            <Field
              label="Costo unitario (CLP)"
              name="cost"
              type="number"
              min="0"
              max="1000000000"
              step="1"
            />
            <Field
              label="Unidades en casa"
              name="stock"
              type="number"
              min="0"
              max="100000"
              defaultValue="0"
              step="1"
            />
          </div>
        </>
      )}
      {kind === "campaign" && (
        <>
          <Field label="Marca" name="brand" list="brands" maxLength={160} />
          <Field
            label="Nombre de campaña"
            name="name"
            placeholder="Campaña 18"
            maxLength={160}
          />
          <Field
            label="Fecha de cierre"
            name="due"
            type="date"
            defaultValue={today()}
          />
        </>
      )}
      {kind === "invoice" && (
        <>
          <Select label="Campaña" name="campaignId" defaultValue="">
            <option value="" disabled>
              Selecciona una campaña
            </option>
            {s.campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.brand} · {c.name}
              </option>
            ))}
          </Select>
          <Field
            label="Total real de la factura (CLP)"
            name="amount"
            type="number"
            min="1"
            max="1000000000"
            step="1"
          />
          <Field
            label="Vencimiento"
            name="due"
            type="date"
            defaultValue={today()}
          />
          <Field
            label="Notas / cargos incluidos"
            name="notes"
            required={false}
            maxLength={2000}
          />
        </>
      )}
      {kind === "supplierPayment" && (
        <>
          <Select label="Factura pendiente" name="invoiceId" defaultValue="">
            <option value="" disabled>
              Selecciona una factura
            </option>
            {s.invoices
              .filter((i) => invoiceBalance(s, i) > 0)
              .map((i) => {
                const c = s.campaigns.find((c) => c.id === i.campaignId);
                return (
                  <option key={i.id} value={i.id}>
                    {c?.brand} · {c?.name} · {clp(invoiceBalance(s, i))}
                  </option>
                );
              })}
          </Select>
          <Field
            label="Monto pagado (CLP)"
            name="amount"
            type="number"
            min="1"
            max="1000000000"
            step="1"
          />
          <Field
            label="Fecha del pago"
            name="date"
            type="date"
            defaultValue={today()}
          />
        </>
      )}
      {kind === "stock" && (
        <>
          <Select label="Producto" name="productId">
            {s.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.variant} · {p.stock} disponibles
              </option>
            ))}
          </Select>
          <Field
            label="Unidades que entran (+) o salen (−)"
            name="quantity"
            type="number"
            min="-100000"
            max="100000"
            step="1"
          />
          <Field
            label="Motivo"
            name="reason"
            placeholder="Compra para stock, pérdida, corrección…"
            maxLength={160}
          />
        </>
      )}
    </>
  );
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className={`modal ${kind === "sale" ? "wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          disabled={busy}
          aria-label="Cerrar formulario"
          onClick={close}
        >
          <X />
        </button>
      </div>
      {kind === "sale" ? (
        <SaleForm
          s={s}
          selectedClient={selectedClient}
          campaignId={campaignId}
          saveClient={saveInline || save}
          busy={busy}
          save={save}
        />
      ) : (
        <form onSubmit={submit}>
          {content}
          <datalist id="brands">
            {[
              "Ésika",
              "Avon",
              "Natura",
              "L’Bel",
              "Cyzone",
              ...new Set(s.products.map((p) => p.brand)),
            ].map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button secondary disabled={busy} onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
type DraftLine = {
  key: string;
  productId: string;
  quantity: number;
  price: number;
  cost: number;
  source: "stock" | "campaign";
  campaignId: string;
};
function SaleForm({
  s,
  selectedClient,
  campaignId,
  saveClient,
  busy,
  save,
}: {
  s: State;
  selectedClient: string | null;
  campaignId?: string | null;
  saveClient: (command: Command) => Promise<void>;
  busy: boolean;
  save: (c: Command) => Promise<void>;
}) {
  const newLine = (): DraftLine => ({
    key: uid(),
    productId: "",
    quantity: 1,
    price: 0,
    cost: 0,
    source: campaignId ? "campaign" : "stock",
    campaignId: campaignId || "",
  });
  const [lines, setLines] = useState<DraftLine[]>([newLine()]);
  const [mode, setMode] = useState("full");
  const [count, setCount] = useState(2);
  const [error, setError] = useState("");
  const [clientId, setClientId] = useState(selectedClient || "");
  const [creatingClient, setCreatingClient] = useState(false);
  const total = lines.reduce((n, l) => n + l.price * l.quantity, 0);
  function update(key: string, values: Partial<DraftLine>) {
    setLines((old) =>
      old.map((l) => (l.key === key ? { ...l, ...values } : l)),
    );
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const date = String(f.get("date"));
    const installments =
      mode === "installments"
        ? Array.from({ length: count }, (_, i) => ({
            due: String(f.get(`due${i}`)),
            amount: Number(f.get(`amount${i}`)),
          }))
        : [{ due: String(f.get("due") || date), amount: total }];
    try {
      await save({
        type: "sale",
        id: uid(),
        clientId,
        campaignId: campaignId || undefined,
        date,
        lines: lines.map(({ key: _key, ...l }) => l),
        payment: mode === "full" ? total : Number(f.get("initial") || 0),
        installments,
      });
    } catch (e) {
      setError(authMessage(e));
    }
  }
  return (
    <>
      <form onSubmit={submit}>
        {!s.products.length && (
          <div className="notice">
            Agrega un producto en Inventario para incluirlo en este pedido.
          </div>
        )}
        <div className="form-grid">
          <div className="client-picker">
            <div className="field-heading">
              <span>Cliente</span>
              <button
                type="button"
                className="inline-link"
                onClick={() => setCreatingClient(true)}
              >
                <Plus size={14} /> Nuevo cliente
              </button>
            </div>
            <Select
              label="Seleccionar cliente"
              name="clientId"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
            >
              <option value="" disabled>
                Selecciona un cliente
              </option>
              {s.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <Field
            label="Fecha del pedido"
            name="date"
            type="date"
            defaultValue={today()}
          />
        </div>
        <h3>Productos</h3>
        {lines.map((l, index) => (
          <div className="line-editor" key={l.key}>
            <div className="line-heading">
              <strong>Producto {index + 1}</strong>
              {lines.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Quitar producto ${index + 1}`}
                  onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                >
                  <Minus size={16} />
                </button>
              )}
            </div>
            <Select
              label="Producto y variante"
              value={l.productId}
              onChange={(e) => {
                const p = s.products.find((p) => p.id === e.target.value)!;
                update(l.key, {
                  productId: p.id,
                  price: p.price,
                  cost: p.cost,
                  campaignId: campaignId || "",
                });
              }}
            >
              <option value="" disabled>
                Selecciona un producto
              </option>
              {s.products
                .filter(
                  (p) =>
                    !campaignId ||
                    p.brand.toLocaleLowerCase() ===
                      s.campaigns
                        .find((c) => c.id === campaignId)
                        ?.brand.toLocaleLowerCase(),
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.variant || p.brand}
                  </option>
                ))}
            </Select>
            <div className="form-grid">
              <Select
                label="Origen"
                value={l.source}
                onChange={(e) =>
                  update(l.key, {
                    source: e.target.value as DraftLine["source"],
                  })
                }
              >
                <option value="stock">Disponible en casa</option>
                <option value="campaign">Encargo por campaña</option>
              </Select>
              {l.source === "campaign" && !campaignId ? (
                <Select
                  label="Campaña"
                  value={l.campaignId}
                  onChange={(e) =>
                    update(l.key, { campaignId: e.target.value })
                  }
                >
                  <option value="" disabled>
                    Selecciona campaña
                  </option>
                  {s.campaigns
                    .filter(
                      (c) =>
                        c.brand.toLocaleLowerCase() ===
                        s.products
                          .find((p) => p.id === l.productId)
                          ?.brand.toLocaleLowerCase(),
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.brand} · {c.name}
                      </option>
                    ))}
                </Select>
              ) : l.source === "stock" ? (
                <p className="stock-hint">
                  {s.products.find((p) => p.id === l.productId)?.stock || 0}{" "}
                  unidades disponibles
                </p>
              ) : null}
              <Field
                label="Cantidad"
                type="number"
                min="1"
                max="10000"
                step="1"
                value={l.quantity}
                onChange={(e) =>
                  update(l.key, { quantity: Number(e.target.value) })
                }
              />
              <Field
                label="Precio unitario (CLP)"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                value={l.price}
                onChange={(e) =>
                  update(l.key, { price: Number(e.target.value) })
                }
              />
              <Field
                label="Costo unitario (CLP)"
                type="number"
                min="0"
                max="1000000000"
                step="1"
                value={l.cost}
                onChange={(e) =>
                  update(l.key, { cost: Number(e.target.value) })
                }
              />
            </div>
          </div>
        ))}
        <button
          type="button"
          className="inline-link"
          disabled={lines.length >= 20}
          onClick={() => setLines([...lines, newLine()])}
        >
          + Agregar otro producto
        </button>
        <div className="sale-total">
          Total del pedido <strong>{clp(total)}</strong>
        </div>
        <Select
          label="Forma de pago"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="full">Pagó el total</option>
          <option value="pending">Pendiente / abonos libres</option>
          <option value="installments">Cuotas con fechas acordadas</option>
        </Select>
        {mode !== "full" && (
          <>
            <Field
              label="Abono inicial (CLP)"
              name="initial"
              type="number"
              min="0"
              max={total}
              step="1"
              defaultValue="0"
            />
            {mode === "pending" ? (
              <Field
                label="Fecha acordada de pago"
                name="due"
                type="date"
                defaultValue={today()}
              />
            ) : (
              <>
                <Select
                  label="Cantidad de cuotas"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {[2, 3, 4, 5, 6, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
                <p className="form-hint">
                  Las cuotas reparten el total del pedido.
                </p>
                <div key={`${count}-${total}`}>
                  {Array.from({ length: count }, (_, i) => (
                    <div className="form-grid" key={i}>
                      <Field
                        label={`Cuota ${i + 1} (CLP)`}
                        name={`amount${i}`}
                        type="number"
                        min="1"
                        max="1000000000"
                        step="1"
                        defaultValue={
                          Math.floor(total / count) +
                          (i === count - 1 ? total % count : 0)
                        }
                      />
                      <Field
                        label="Vencimiento"
                        name={`due${i}`}
                        type="date"
                        defaultValue={today()}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {error && (
          <div className="notice" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button
            type="submit"
            disabled={busy || !s.clients.length || !s.products.length}
          >
            {busy ? "Guardando…" : "Guardar pedido"}
          </Button>
        </div>
      </form>
      {creatingClient && (
        <ModalForm
          kind="client"
          s={s}
          selectedClient={null}
          busy={busy}
          close={() => setCreatingClient(false)}
          save={async (command) => {
            await saveClient(command);
            if (command.type === "client") setClientId(command.client.id);
            setCreatingClient(false);
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
