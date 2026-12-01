"use client";

import type { TutorAvatar } from "@mon-prof/db/constants";
import { useActionState, useRef, useState } from "react";
import { Button, Checkbox, ErrorList, Field, FormMessage, SelectField } from "@/components/ui";
import { type FormState, IDLE } from "@/lib/forms/form-data";
import { submitWithoutReset } from "@/lib/forms/submit";

/** Valeurs de départ du formulaire (profil existant ou valeurs par défaut). */
export interface ChildFormValues {
  firstName: string;
  sex: "female" | "male" | "";
  birthDate: string;
  grade: string;
  schoolYear: string;
  repeatedGrades: number[];
  adhd: boolean;
  sessionMinutes: string;
  breakEveryMinutes: string;
  helps: string;
  discourages: string;
  interests: string;
  tutorAvatar: TutorAvatar | "";
  tutorName: string;
  hasPin: boolean;
  calmMode: boolean;
  voiceSpeed: string;
  textSize: string;
  wideLetterSpacing: boolean;
}

const REPEATABLE = [
  { value: 0, label: "Maternelle" },
  { value: 1, label: "1re année" },
  { value: 2, label: "2e année" },
  { value: 3, label: "3e année" },
  { value: 4, label: "4e année" },
  { value: 5, label: "5e année" },
  { value: 6, label: "6e année" },
];

const AVATARS: { value: TutorAvatar; label: string; emoji: string }[] = [
  { value: "femme", label: "Prof femme", emoji: "👩‍🏫" },
  { value: "homme", label: "Prof homme", emoji: "👨‍🏫" },
];

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export function ChildForm({
  mode,
  action,
  initial,
}: {
  mode: "create" | "edit";
  action: Action;
  initial: ChildFormValues;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.fieldErrors ?? {};
  const sent = state.values;

  // Après une erreur, on remet ce qui avait été saisi (sauf le NIP).
  const text = (name: keyof ChildFormValues): string => {
    const value = sent?.[name];
    return typeof value === "string" ? value : String(initial[name]);
  };
  const checked = (name: keyof ChildFormValues): boolean =>
    sent === undefined ? Boolean(initial[name]) : sent[name] === "on";
  const repeated: number[] = Array.isArray(sent?.repeatedGrades)
    ? (sent.repeatedGrades as string[]).map(Number)
    : initial.repeatedGrades;

  const [avatar, setAvatar] = useState<TutorAvatar | "">(
    (typeof sent?.tutorAvatar === "string" ? sent.tutorAvatar : initial.tutorAvatar) as TutorAvatar | "",
  );
  const [pinAction, setPinAction] = useState(
    typeof sent?.pinAction === "string" ? sent.pinAction : "keep",
  );

  return (
    <form
      action={formAction}
      onSubmit={submitWithoutReset(formAction)}
      noValidate
      className="space-y-6"
    >
      <FormMessage status={state.status} message={state.message} />

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">Choisis ton prof</legend>
        {mode === "create" && (
          <p className="mb-4 text-ink-soft">
            Cette étape, c&apos;est l&apos;enfant qui la fait : il écoute les deux profs autant
            qu&apos;il veut, puis il touche celui qu&apos;il préfère.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label="Avatar du prof">
          {AVATARS.map((option) => (
            <AvatarCard
              key={option.value}
              {...option}
              selected={avatar === option.value}
              onSelect={() => setAvatar(option.value)}
            />
          ))}
        </div>
        <input type="hidden" name="tutorAvatar" value={avatar} />
        <ErrorList id="avatar-erreur" errors={errors.tutorAvatar} />

        <div className="mt-6">
          {mode === "create" ? (
            <Field
              label="Nom du prof"
              name="tutorName"
              required
              maxLength={30}
              defaultValue={text("tutorName")}
              errors={errors.tutorName}
              hint="Choisi avec l'enfant. Il ne changera plus ensuite, pour que la relation se construise."
            />
          ) : (
            <p>
              <span className="font-medium">Nom du prof :</span> {initial.tutorName}{" "}
              <span className="text-sm text-ink-soft">(ne change pas)</span>
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">L&apos;enfant</legend>
        <Field
          label="Prénom"
          name="firstName"
          required
          maxLength={40}
          autoComplete="off"
          defaultValue={text("firstName")}
          errors={errors.firstName}
        />
        <div className="mb-4">
          <p className="mb-1 font-medium" id="sexe-titre">
            Sexe
          </p>
          <p className="mb-2 text-sm text-ink-soft">Pour les accords du prof (« prêt » ou « prête »).</p>
          <div className="flex gap-6" role="radiogroup" aria-labelledby="sexe-titre">
            {[
              { value: "female", label: "Fille" },
              { value: "male", label: "Garçon" },
            ].map((option) => (
              <label key={option.value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="sex"
                  value={option.value}
                  defaultChecked={text("sex") === option.value}
                  className="size-5"
                />
                {option.label}
              </label>
            ))}
          </div>
          <ErrorList id="sexe-erreur" errors={errors.sex} />
        </div>
        <Field
          label="Date de naissance"
          name="birthDate"
          type="date"
          required
          defaultValue={text("birthDate")}
          errors={errors.birthDate}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Niveau" name="grade" defaultValue={text("grade")} errors={errors.grade}>
            <option value="3">3e année</option>
            <option value="4">4e année</option>
          </SelectField>
          <Field
            label="Année scolaire"
            name="schoolYear"
            required
            placeholder="2026-2027"
            defaultValue={text("schoolYear")}
            errors={errors.schoolYear}
          />
        </div>
        <fieldset className="mb-2">
          <legend className="mb-1 font-medium">Parcours scolaire : année(s) reprise(s)</legend>
          <p className="mb-2 text-sm text-ink-soft">
            Facultatif. Le prof en tient compte pour la confiance en soi, sans jamais en parler à
            l&apos;enfant.
          </p>
          <div className="flex flex-wrap gap-x-6">
            {REPEATABLE.map((grade) => (
              <Checkbox
                key={grade.value}
                label={grade.label}
                name="repeatedGrades"
                value={String(grade.value)}
                defaultChecked={repeated.includes(grade.value)}
              />
            ))}
          </div>
          <ErrorList id="parcours-erreur" errors={errors.repeatedGrades} />
        </fieldset>
      </fieldset>

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">TDAH et séances</legend>
        <Checkbox
          label="TDAH"
          name="adhd"
          defaultChecked={checked("adhd")}
          hint="Active la structure de séance adaptée (étapes courtes, pauses bouge)."
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Durée d'une séance (minutes)"
            name="sessionMinutes"
            type="number"
            min={10}
            max={60}
            required
            defaultValue={text("sessionMinutes")}
            errors={errors.sessionMinutes}
            hint="Conseillé : 20 à 25 minutes."
          />
          <Field
            label="Pause bouge toutes les (minutes)"
            name="breakEveryMinutes"
            type="number"
            min={3}
            max={30}
            required
            defaultValue={text("breakEveryMinutes")}
            errors={errors.breakEveryMinutes}
            hint="Conseillé : 8 à 10 minutes."
          />
        </div>
      </fieldset>

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">Pour aider le prof</legend>
        <TextArea label="Ce qui l'aide" name="helps" value={text("helps")} errors={errors.helps} />
        <TextArea
          label="Ce qui le décourage"
          name="discourages"
          value={text("discourages")}
          errors={errors.discourages}
        />
        <TextArea
          label="Intérêts"
          name="interests"
          value={text("interests")}
          errors={errors.interests}
          hint="Ex. hockey, dinosaures, Minecraft. Le prof s'en sert pour ses exemples."
        />
      </fieldset>

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">Préférences</legend>
        <Checkbox
          label="Mode calme"
          name="calmMode"
          defaultChecked={checked("calmMode")}
          hint="Moins d'animations et de sons."
        />
        <Checkbox
          label="Lettres plus espacées"
          name="wideLetterSpacing"
          defaultChecked={checked("wideLetterSpacing")}
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Vitesse de la voix"
            name="voiceSpeed"
            defaultValue={text("voiceSpeed")}
            errors={errors.voiceSpeed}
          >
            <option value="slower">Plus lente</option>
            <option value="normal">Normale</option>
            <option value="faster">Plus rapide</option>
          </SelectField>
          <SelectField
            label="Taille du texte"
            name="textSize"
            defaultValue={text("textSize")}
            errors={errors.textSize}
          >
            <option value="normal">Normale</option>
            <option value="large">Grande</option>
            <option value="xlarge">Très grande</option>
          </SelectField>
        </div>
      </fieldset>

      <fieldset className="rounded-3xl bg-surface p-6 shadow-sm">
        <legend className="px-2 text-xl font-semibold">NIP (facultatif)</legend>
        <p className="mb-4 text-ink-soft">
          Un NIP à 4 chiffres pour que chaque enfant ouvre seulement son profil.
        </p>
        {mode === "edit" && (
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-2" role="radiogroup" aria-label="NIP">
            {(initial.hasPin
              ? [
                  { value: "keep", label: "Garder le NIP actuel" },
                  { value: "set", label: "Changer le NIP" },
                  { value: "remove", label: "Retirer le NIP" },
                ]
              : [
                  { value: "keep", label: "Pas de NIP" },
                  { value: "set", label: "Ajouter un NIP" },
                ]
            ).map((option) => (
              <label key={option.value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="pinAction"
                  value={option.value}
                  checked={pinAction === option.value}
                  onChange={() => setPinAction(option.value)}
                  className="size-5"
                />
                {option.label}
              </label>
            ))}
          </div>
        )}
        {(mode === "create" || pinAction === "set") && (
          <Field
            label={mode === "create" ? "NIP" : "Nouveau NIP"}
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]{4}"
            maxLength={4}
            errors={errors.pin}
            hint={mode === "create" ? "Laisse vide pour ne pas mettre de NIP." : undefined}
          />
        )}
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? "Enregistrement…" : mode === "create" ? "Créer le profil" : "Enregistrer"}
      </Button>
    </form>
  );
}

function TextArea({
  label,
  name,
  value,
  errors,
  hint,
}: {
  label: string;
  name: string;
  value: string;
  errors?: string[];
  hint?: string;
}) {
  const id = `champ-${name}`;
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block font-medium">
        {label} <span className="text-sm font-normal text-ink-soft">(facultatif)</span>
      </label>
      <textarea
        id={id}
        name={name}
        rows={2}
        maxLength={500}
        defaultValue={value}
        aria-describedby={hint ? `${id}-aide` : undefined}
        className="w-full rounded-xl border border-ink-soft/40 bg-white px-3 py-2"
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

/** Carte d'un avatar : écouter la présentation, puis choisir. */
function AvatarCard({
  value,
  label,
  emoji,
  selected,
  onSelect,
}: {
  value: TutorAvatar;
  label: string;
  emoji: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "playing" | "error">("idle");

  const listen = async () => {
    audio.current?.pause();
    setStatus("loading");
    const player = new Audio(`/api/voix/presentation?avatar=${value}`);
    audio.current = player;
    player.onended = () => setStatus("idle");
    player.onerror = () => setStatus("error");
    try {
      await player.play();
      setStatus("playing");
    } catch {
      setStatus("error");
    }
  };

  return (
    <div
      className={`flex flex-col items-center gap-3 rounded-3xl border-2 p-6 ${
        selected ? "border-primary bg-primary/5" : "border-ink-soft/20"
      }`}
    >
      <span aria-hidden="true" className="text-6xl">
        {emoji}
      </span>
      <button
        type="button"
        onClick={() => void listen()}
        className="rounded-full border border-ink-soft/40 px-4 py-2"
        aria-label={`Écouter : ${label}`}
      >
        🔊 {status === "loading" ? "Un instant…" : "Écouter"}
      </button>
      {status === "error" && (
        <span className="text-sm text-almost-ink">Voix indisponible pour l&apos;instant.</span>
      )}
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className={`w-full rounded-full px-4 py-3 font-semibold ${
          selected ? "bg-primary text-white" : "bg-bg text-ink"
        }`}
      >
        {selected ? `✓ ${label}` : `Choisir : ${label}`}
      </button>
    </div>
  );
}
