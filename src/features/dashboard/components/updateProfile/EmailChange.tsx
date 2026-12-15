"use client";

import styles from "./UpdateProfile.module.css";
import { useState, type KeyboardEvent } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import {
  requestEmailChangeSchema,
  confirmEmailChangeSchema,
  type RequestEmailChangeInput,
  type ConfirmEmailChangeInput,
} from "@/lib/auth/auth.schema";
import { readErrorCode, type AppErrorCode } from "@/lib/errors/appError";
import { useIssueMessage } from "@/shared/hooks/useIssueMessage";

export interface EmailAccountInfo {
  hasPassword: boolean;
  googleLinked: boolean;
}

// Erreurs serveur rattachées à un champ ; les autres s'affichent en message global
const REQUEST_ERROR_FIELDS: Partial<Record<AppErrorCode, keyof RequestEmailChangeInput>> = {
  sameEmail: "newEmail",
  userExists: "newEmail",
  currentPasswordIncorrect: "currentPassword",
};
const CONFIRM_ERROR_FIELDS: Partial<Record<AppErrorCode, keyof ConfirmEmailChangeInput>> = {
  invalidCode: "code",
  tooManyAttempts: "code",
  passwordRequired: "password",
};

/** Même règle que le serveur : le bouton d'envoi n'apparaît qu'avec un format valide */
const isValidEmail = (value: string) => requestEmailChangeSchema.shape.newEmail.safeParse(value).success;

interface EmailChangeProps {
  currentEmail: string;
  /** null tant que /api/auth/pickup n'a pas répondu : le bouton Modifier attend */
  account: EmailAccountInfo | null;
  onChanged: () => Promise<void>;
}

export default function EmailChange({ currentEmail, account, onChanged }: EmailChangeProps) {
  const t = useTranslations("dashboard.profile.emailChange");
  const tProfile = useTranslations("dashboard.profile");
  const tErrors = useTranslations("errors");
  const tv = useIssueMessage("errors.validation");

  const [open, setOpen] = useState(false);
  // Adresse du dernier code envoyé ; null = étape 1
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestForm = useForm<RequestEmailChangeInput>({
    resolver: zodResolver(requestEmailChangeSchema),
    defaultValues: { newEmail: "" },
  });
  const confirmForm = useForm<ConfirmEmailChangeInput>({
    resolver: zodResolver(confirmEmailChangeSchema),
  });

  const newEmail = requestForm.watch("newEmail");
  const emailIsValid = isValidEmail(newEmail);
  // Compte Google sans mot de passe : il en choisit un, sinon il ne pourrait plus se connecter
  const needsNewPassword = account !== null && !account.hasPassword;

  const close = () => {
    setOpen(false);
    setCodeSentTo(null);
    setError(null);
    requestForm.reset({ newEmail: "" });
    confirmForm.reset();
  };

  const sendCode = requestForm.handleSubmit(async (data) => {
    try {
      setIsLoading(true);
      setError(null);

      const res = await fetch("/api/auth/email-change/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const code = await readErrorCode(res);
        const field = REQUEST_ERROR_FIELDS[code];
        if (field) requestForm.setError(field, { type: "server", message: tErrors(code) });
        else setError(tErrors(code));
        return;
      }

      setCodeSentTo(data.newEmail);
      // newEmail n'a pas de champ à l'étape 2 : il voyage dans les valeurs du formulaire
      confirmForm.reset({
        newEmail: data.newEmail,
        code: "",
        ...(needsNewPassword && { password: "", confirmPassword: "" }),
      });
    } catch {
      setError(tErrors("serverError"));
    } finally {
      setIsLoading(false);
    }
  });

  const confirm = confirmForm.handleSubmit(async (data) => {
    try {
      setIsLoading(true);
      setError(null);

      const res = await fetch("/api/auth/email-change/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const code = await readErrorCode(res);
        const field = CONFIRM_ERROR_FIELDS[code];
        if (field) confirmForm.setError(field, { type: "server", message: tErrors(code) });
        else setError(tErrors(code));
        return;
      }

      close();
      await onChanged();
    } catch {
      setError(tErrors("serverError"));
    } finally {
      setIsLoading(false);
    }
  });

  // Ces champs sont dans le <form> du profil : Entrée lancerait « Enregistrer le profil ».
  // On l'envoie plutôt à l'étape en cours.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !open) return;
    e.preventDefault();
    if (isLoading) return;
    if (codeSentTo) void confirm();
    else if (emailIsValid) void sendCode();
  };

  const requestErrors = requestForm.formState.errors;
  const confirmErrors = confirmForm.formState.errors;

  return (
    <div className={styles.inputs} onKeyDown={onKeyDown}>
      <label htmlFor="email">{tProfile("email")}</label>
      <div className={styles.emailRow}>
        <input id="email" type="email" value={currentEmail} readOnly />
        {!open && account && (
          <button type="button" className={styles.secondaryButton} onClick={() => setOpen(true)}>
            {t("edit")}
          </button>
        )}
      </div>

      {open && (
        <div className={styles.emailChange}>
          {account?.googleLinked && <p className={styles.warning}>{t("googleWarning")}</p>}

          <label htmlFor="newEmail">{t("newEmail")}</label>
          <input
            id="newEmail"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={!!requestErrors.newEmail}
            {...requestForm.register("newEmail", {
              // Adresse modifiée après l'envoi : le code reçu ne vaut plus pour elle
              onChange: () => setCodeSentTo(null),
            })}
          />
          {requestErrors.newEmail && <span>{tv(requestErrors.newEmail.message)}</span>}

          {account?.hasPassword && emailIsValid && !codeSentTo && (
            <>
              <label htmlFor="emailChangePassword">{tProfile("currentPassword")}</label>
              <input
                id="emailChangePassword"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!requestErrors.currentPassword}
                {...requestForm.register("currentPassword")}
              />
              {requestErrors.currentPassword && <span>{tv(requestErrors.currentPassword.message)}</span>}
            </>
          )}

          {codeSentTo && (
            <>
              <p className={styles.notice} role="status">{t("codeSent", { email: codeSentTo })}</p>
              <label htmlFor="emailCode">{t("code")}</label>
              <input
                id="emailCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                aria-invalid={!!confirmErrors.code}
                {...confirmForm.register("code")}
              />
              {confirmErrors.code && <span>{tv(confirmErrors.code.message)}</span>}
              <button type="button" className={styles.linkButton} onClick={() => void sendCode()} disabled={isLoading}>
                {t("resend")}
              </button>

              {needsNewPassword && (
                <>
                  <label htmlFor="emailChangeNewPassword">{tProfile("newPassword")}</label>
                  <input
                    id="emailChangeNewPassword"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={!!confirmErrors.password}
                    {...confirmForm.register("password")}
                  />
                  {confirmErrors.password && <span>{tv(confirmErrors.password.message)}</span>}

                  <label htmlFor="emailChangeConfirmPassword">{tProfile("confirmPassword")}</label>
                  <input
                    id="emailChangeConfirmPassword"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={!!confirmErrors.confirmPassword}
                    {...confirmForm.register("confirmPassword")}
                  />
                  {confirmErrors.confirmPassword && <span>{tv(confirmErrors.confirmPassword.message)}</span>}
                </>
              )}
            </>
          )}

          {error && <p role="alert" className={styles.formError}>{error}</p>}

          <div className={styles.stepActions}>
            <button type="button" className={styles.secondaryButton} onClick={close}>
              {t("cancel")}
            </button>
            {codeSentTo ? (
              <button type="button" className={styles.primaryButton} onClick={() => void confirm()} disabled={isLoading}>
                {isLoading ? t("confirming") : t("confirm")}
              </button>
            ) : (
              emailIsValid && (
                <button type="button" className={styles.primaryButton} onClick={() => void sendCode()} disabled={isLoading}>
                  {isLoading ? t("sending") : t("sendCode")}
                </button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}