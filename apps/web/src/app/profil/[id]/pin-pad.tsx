"use client";

import { useActionState, useState } from "react";
import { enterPinAction } from "@/app/actions/profiles";
import { IDLE } from "@/lib/forms/form-data";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/** Pavé numérique géant pour le NIP à 4 chiffres (docs/design-ui.md). */
export function PinPad({ childId }: { childId: string }) {
  const [state, action, pending] = useActionState(enterPinAction.bind(null, childId), IDLE);
  const [pin, setPin] = useState("");

  const press = (digit: string) => setPin((current) => (current.length < 4 ? current + digit : current));
  const erase = () => setPin((current) => current.slice(0, -1));
  const message = state.message ?? state.fieldErrors?.pin?.[0];

  return (
    <form
      action={(formData) => {
        setPin("");
        action(formData);
      }}
      className="flex flex-col items-center"
    >
      <label htmlFor="nip" className="sr-only">
        NIP à 4 chiffres
      </label>
      <input
        id="nip"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        pattern="[0-9]{4}"
        maxLength={4}
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
        className="mb-4 w-48 rounded-2xl border border-ink-soft/40 bg-white py-3 text-center text-4xl tracking-[0.5em]"
        aria-describedby={message ? "nip-message" : undefined}
      />
      <p id="nip-message" role="status" className="mb-6 min-h-7 text-lg text-almost-ink">
        {message}
      </p>
      <div className="grid grid-cols-3 gap-4">
        {KEYS.map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => press(digit)}
            className="size-20 rounded-2xl bg-surface text-3xl font-semibold shadow-sm"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onClick={erase}
          className="size-20 rounded-2xl bg-surface text-xl shadow-sm"
          aria-label="Effacer"
        >
          ⌫
        </button>
        <button
          type="button"
          onClick={() => press("0")}
          className="size-20 rounded-2xl bg-surface text-3xl font-semibold shadow-sm"
        >
          0
        </button>
        <button
          type="submit"
          disabled={pin.length !== 4 || pending}
          className="size-20 rounded-2xl bg-primary text-xl font-semibold text-white shadow-sm disabled:opacity-50"
        >
          OK
        </button>
      </div>
    </form>
  );
}
