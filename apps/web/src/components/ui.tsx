import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Composants simples de l'interface parent et des écrans d'accès.
 * Le design final viendra plus tard, avec les enfants (docs/design-ui.md).
 */

export function PageShell({
  title,
  children,
  wide = false,
  back,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
  back?: { href: string; label: string };
}) {
  return (
    <main className="min-h-screen bg-bg px-4 py-10 text-ink">
      <div className={`mx-auto ${wide ? "max-w-3xl" : "max-w-md"}`}>
        {back !== undefined && (
          <Link href={back.href} className="mb-4 inline-block text-sm text-ink-soft underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-surface p-6 shadow-sm ${className}`}>{children}</section>;
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  return (
    <p className="text-ink-soft" role="status">
      {label}
    </p>
  );
}

export function ErrorList({ id, errors }: { id: string; errors?: string[] }) {
  if (errors === undefined || errors.length === 0) {
    return null;
  }
  return (
    <p id={id} className="mt-1 text-sm text-almost-ink">
      {errors.join(" ")}
    </p>
  );
}

const inputClass =
  "w-full rounded-xl border border-ink-soft/40 bg-white px-3 py-2 text-base text-ink aria-[invalid=true]:border-almost";

/** Champ de saisie avec étiquette, aide et erreurs reliées pour les lecteurs d'écran. */
export function Field({
  label,
  name,
  errors,
  hint,
  ...input
}: {
  label: string;
  name: string;
  errors?: string[];
  hint?: string;
} & Omit<ComponentProps<"input">, "name">) {
  const id = input.id ?? `champ-${name}`;
  const hasError = errors !== undefined && errors.length > 0;
  const describedBy = [hint ? `${id}-aide` : null, hasError ? `${id}-erreur` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        {...input}
        id={id}
        name={name}
        className={inputClass}
        aria-invalid={hasError}
        aria-describedby={describedBy || undefined}
      />
      {hint !== undefined && (
        <p id={`${id}-aide`} className="mt-1 text-sm text-ink-soft">
          {hint}
        </p>
      )}
      <ErrorList id={`${id}-erreur`} errors={errors} />
    </div>
  );
}

export function SelectField({
  label,
  name,
  errors,
  hint,
  children,
  ...select
}: {
  label: string;
  name: string;
  errors?: string[];
  hint?: string;
  children: ReactNode;
} & Omit<ComponentProps<"select">, "name">) {
  const id = select.id ?? `champ-${name}`;
  const hasError = errors !== undefined && errors.length > 0;
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <select
        {...select}
        id={id}
        name={name}
        className={inputClass}
        aria-invalid={hasError}
        aria-describedby={hasError ? `${id}-erreur` : hint ? `${id}-aide` : undefined}
      >
        {children}
      </select>
      {hint !== undefined && (
        <p id={`${id}-aide`} className="mt-1 text-sm text-ink-soft">
          {hint}
        </p>
      )}
      <ErrorList id={`${id}-erreur`} errors={errors} />
    </div>
  );
}

export function Checkbox({
  label,
  name,
  hint,
  ...input
}: { label: string; name: string; hint?: string } & Omit<ComponentProps<"input">, "name" | "type">) {
  const id = input.id ?? `champ-${name}-${String(input.value ?? "")}`;
  return (
    <div className="mb-2 flex items-start gap-2">
      <input {...input} id={id} name={name} type="checkbox" className="mt-1 size-5" />
      <label htmlFor={id}>
        {label}
        {hint !== undefined && <span className="block text-sm text-ink-soft">{hint}</span>}
      </label>
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "link" | "danger" }) {
  const styles = {
    primary: "rounded-full bg-primary px-6 py-3 font-semibold text-white disabled:opacity-60",
    /** Action définitive (espace parent seulement) : orange foncé, jamais de rouge. */
    danger: "rounded-full bg-almost-ink px-6 py-3 font-semibold text-white disabled:opacity-60",
    secondary:
      "rounded-full border border-ink-soft/40 bg-surface px-5 py-2 font-medium text-ink disabled:opacity-60",
    link: "text-ink-soft underline",
  }[variant];
  return (
    <button {...props} className={`${styles} ${className}`}>
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  const styles =
    variant === "primary"
      ? "rounded-full bg-primary px-6 py-3 font-semibold text-white"
      : "rounded-full border border-ink-soft/40 bg-surface px-5 py-2 font-medium text-ink";
  return (
    <Link href={href} className={`inline-block ${styles}`}>
      {children}
    </Link>
  );
}

/** Message général d'un formulaire (succès ou erreur), annoncé aux lecteurs d'écran. */
export function FormMessage({ status, message }: { status: string; message?: string }) {
  if (message === undefined) {
    return null;
  }
  const tone = status === "success" ? "bg-success/10 text-success-ink" : "bg-almost/10 text-almost-ink";
  return (
    <p role={status === "error" ? "alert" : "status"} className={`mb-4 rounded-xl p-3 ${tone}`}>
      {message}
    </p>
  );
}
