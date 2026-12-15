"use client";

import styles from "./UpdateProfile.module.css";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  updateProfileSchema,
  updatePasswordSchema,
  type UpdateProfileInput,
  type UpdatePasswordInput,
} from "@/lib/auth/auth.schema";
import { useSession } from "next-auth/react";
import type { User } from "next-auth";
import { useLocale, useTranslations } from "next-intl";
import { readErrorCode, type AppErrorCode } from "@/lib/errors/appError";
import AddressAutocomplete from "@/shared/components/addressAutocomplete/AddressAutocomplete";
import { useIssueMessage } from "@/shared/hooks/useIssueMessage";
import { formatPhone } from "@/shared/utils/phone";
import { useRouter } from "next/navigation";
import EmailChange, { type EmailAccountInfo } from "./EmailChange";

// Erreurs serveur rattachées à un champ ; les autres s'affichent en message global
const PROFILE_ERROR_FIELDS: Partial<Record<AppErrorCode, keyof UpdateProfileInput>> = {
  usernameTaken: "username",
};
const PASSWORD_ERROR_FIELDS: Partial<Record<AppErrorCode, keyof UpdatePasswordInput>> = {
  currentPasswordIncorrect: "currentPassword",
};

type BillingContext = "self" | "payerForTeam" | "billedToAdmin";

interface PickupResponse {
  pickup: { address: string | null; city: string | null; postalCode: string | null } | null;
  billingAddress?: string | null;
  billingEmail?: string | null;
  billingContext?: BillingContext;
  hasPassword?: boolean;
  googleLinked?: boolean;
}

/** Adresse complète affichée dans le champ : « rue, ville, code postal » */
function formatPickupText(pickup: PickupResponse["pickup"]): string {
  return [pickup?.address, pickup?.city, pickup?.postalCode].filter(Boolean).join(", ");
}

interface UpdateProfileProps {
  sessionUser?: User;
  onClose: () => void;
}

export default function UpdateProfile({ sessionUser, onClose }: UpdateProfileProps) {
  const { update } = useSession();
  const tErrors = useTranslations("errors");
  const t = useTranslations("dashboard.profile");
  const currentLocale = useLocale() === "en" ? "en" : "fr";
  // Messages du schéma partagé (clés errors.validation) ; les erreurs serveur sont déjà traduites
  const tv = useIssueMessage("errors.validation");
  const [isLoading, setIsLoading] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // Tant que les adresses ne sont pas chargées, enregistrer enverrait des champs vides et les effacerait
  const [addressesStatus, setAddressesStatus] = useState<"loading" | "ready" | "error">("loading");
  // Texte affiché dans le champ de ramassage (le formulaire ne garde que la rue)
  const [pickupText, setPickupText] = useState("");
  const [billingContext, setBillingContext] = useState<BillingContext>("self");
  const [emailAccount, setEmailAccount] = useState<EmailAccountInfo | null>(null);
  
  const router = useRouter();

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, []);

  const {
    register: registerProfile,
    handleSubmit: handleSubmitProfile,
    formState: { errors: profileErrors },
    reset: resetProfile,
    setError: setProfileFieldError,
    control: controlProfile,
    setValue: setProfileFieldValue,
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      username: "",
      locale: currentLocale,
      phoneNumber: "",
      companyName: "",
      billingEmail: "",
      billingAddress: "",
      pickupAddress: "",
      pickupCity: "",
      pickupPostalCode: "",
      groupStatus: "SOLO",
    },
  });

  // Données de session : une seule source de reset
  useEffect(() => {
    if (!sessionUser) return;
    resetProfile((prev) => ({
      ...prev,
      firstName: sessionUser.firstName || "",
      lastName: sessionUser.lastName || "",
      email: sessionUser.email || "",
      username: sessionUser.username || "",
      locale: sessionUser.locale ?? currentLocale,
      phoneNumber: formatPhone(sessionUser.phoneNumber || ""),
      companyName: sessionUser.companyName || "",
      groupStatus: sessionUser.groupStatus || "SOLO",
    }));
  }, [sessionUser, resetProfile, currentLocale]);

  // Adresses enregistrées (ramassage et facturation)
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/pickup")
      .then(async (res) => {
        if (!res.ok) throw new Error(`pickup ${res.status}`);
        return (await res.json()) as PickupResponse;
      })
      .then((body) => {
        if (cancelled) return;
        setBillingContext(body.billingContext ?? "self");
        setEmailAccount({ hasPassword: body.hasPassword ?? true, googleLinked: body.googleLinked ?? false });
        setProfileFieldValue("billingEmail", body.billingEmail ?? "");
        setProfileFieldValue("billingAddress", body.billingAddress ?? "");
        setProfileFieldValue("pickupAddress", body.pickup?.address ?? "");
        setProfileFieldValue("pickupCity", body.pickup?.city ?? "");
        setProfileFieldValue("pickupPostalCode", body.pickup?.postalCode ?? "");
        setPickupText(formatPickupText(body.pickup));
        setAddressesStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setAddressesStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [setProfileFieldValue]);

  const {
    register: registerPassword,
    handleSubmit: handleSubmitPassword,
    formState: { errors: passwordErrors },
    reset: resetPassword,
    setError: setPasswordFieldError,
  } = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema),
  });

  const onEmailChanged = async () => {
    // Après le changement, le compte a un mot de passe et n'est plus relié à Google :
    // sans cela, un 2e changement dans la même fenêtre afficherait les mauvais champs
    setEmailAccount({ hasPassword: true, googleLinked: false });
    setProfileError(null);
    setProfileSuccess(t("emailChange.updated"));
    // Le jeton relit le courriel en base : session, champ courriel et indice de facturation suivent
    await update();
    router.refresh();
    setTimeout(() => setProfileSuccess(null), 3000);
  };

  const onSubmitProfile = async (data: UpdateProfileInput) => {
    if (addressesStatus !== "ready") return;

    try {
      setIsLoading(true);
      setProfileSuccess(null);
      setProfileError(null);

      const res = await fetch("/api/auth/update-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const code = await readErrorCode(res);
        const field = PROFILE_ERROR_FIELDS[code];
        if (field) setProfileFieldError(field, { type: "server", message: tErrors(code) });
        else setProfileError(tErrors(code));
        return;
      }

      setProfileSuccess(t("profileUpdated"));
      await update();
      router.refresh();

      // Langue changée : on recharge la même page dans la nouvelle langue
      if (data.locale !== currentLocale) {
        const { pathname, search } = window.location;
        window.location.assign(pathname.replace(/^\/(fr|en)(?=\/|$)/, `/${data.locale}`) + search);
        return;
      }

      setTimeout(() => setProfileSuccess(null), 3000);
    } catch {
      setProfileError(tErrors("serverError"));
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmitPassword = async (data: UpdatePasswordInput) => {
    try {
      setIsLoading(true);
      setPasswordSuccess(null);
      setPasswordError(null);

      const res = await fetch("/api/auth/update-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const code = await readErrorCode(res);
        const field = PASSWORD_ERROR_FIELDS[code];
        if (field) setPasswordFieldError(field, { type: "server", message: tErrors(code) });
        else setPasswordError(tErrors(code));
        return;
      }

      setPasswordSuccess(t("passwordUpdated"));
      resetPassword();

      setTimeout(() => setPasswordSuccess(null), 3000);
    } catch {
      setPasswordError(tErrors("serverError"));
    } finally {
      setIsLoading(false);
    }
  };

  const saveDisabled = isLoading || addressesStatus !== "ready";

  return (
    <div className={styles.fixedContainer}>
      <div className={styles.mainContainer}>
        <div className={styles.header}>
          <h2>{t("title")}</h2>
          <button onClick={onClose}>{t("close")}</button>
        </div>

        {/* Profile Form */}
        <div className={styles.personalInfos}>
          <h3 className="text-xl font-semibold mb-4">{t("profileInfo")}</h3>

          {profileSuccess && (
            <div className="mb-4 p-3 bg-green-100 text-green-700 rounded">{profileSuccess}</div>
          )}

          {profileError && (
            <p role="alert" className={styles.formError}>{profileError}</p>
          )}

          {addressesStatus === "error" && (
            <p role="alert" className={styles.formError}>{tErrors("serverError")}</p>
          )}

          <form onSubmit={handleSubmitProfile(onSubmitProfile)} className="space-y-4">
            <div className={styles.formGroup}>
              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("firstName")}</label>
                <input {...registerProfile("firstName")} type="text" className="w-full px-3 py-2 border rounded" />
                {profileErrors.firstName && (
                  <span className="text-red-500 text-sm">{tv(profileErrors.firstName.message)}</span>
                )}
              </div>

              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("lastName")}</label>
                <input {...registerProfile("lastName")} type="text" className="w-full px-3 py-2 border rounded" />
                {profileErrors.lastName && (
                  <span className="text-red-500 text-sm">{tv(profileErrors.lastName.message)}</span>
                )}
              </div>
            </div>

            

            <div className={styles.formGroup}>
              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("phone")}</label>
                <input
                  {...registerProfile("phoneNumber", {
                    // Même format qu'à l'inscription : (438) 722-3922
                    onChange: (e) => setProfileFieldValue("phoneNumber", formatPhone(e.target.value)),
                  })}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className="w-full px-3 py-2 border rounded"
                />
                {profileErrors.phoneNumber && (
                  <span className="text-red-500 text-sm">{tv(profileErrors.phoneNumber.message)}</span>
                )}
              </div>

              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("companyName")}</label>
                <input {...registerProfile("companyName")} type="text" className="w-full px-3 py-2 border rounded" />
                {profileErrors.companyName && (
                  <span className="text-red-500 text-sm">{tv(profileErrors.companyName.message)}</span>
                )}
              </div>
            </div>

            <div className={styles.formGroup}>
              <div className={styles.inputs}>
                <label htmlFor="username">{t("username")}</label>
                <input
                  id="username"
                  {...registerProfile("username")}
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                {profileErrors.username && <span>{tv(profileErrors.username.message)}</span>}
              </div>
              
              <div className={styles.inputs}>
                <label htmlFor="pickupAddress" className="block text-sm font-medium">{t("pickupAddress")}</label>
                <Controller
                  control={controlProfile}
                  name="pickupAddress"
                  render={({ field }) => (
                    <AddressAutocomplete
                      id="pickupAddress"
                      value={pickupText}
                      onChange={(text: string) => {
                        // Saisie à la main : l'ancienne ville et l'ancien code postal ne correspondent plus
                        setPickupText(text);
                        field.onChange(text);
                        setProfileFieldValue("pickupCity", "");
                        setProfileFieldValue("pickupPostalCode", "");
                      }}
                      onBlur={field.onBlur}
                      inputRef={field.ref}
                      onSelect={(addr) => {
                        // Ville et code postal d'abord : la validation de la rue en dépend
                        setProfileFieldValue("pickupCity", addr?.city ?? "");
                        setProfileFieldValue("pickupPostalCode", addr?.postalCode ?? "");
                        setProfileFieldValue(
                          "pickupAddress",
                          addr ? `${addr.streetNumber} ${addr.streetName}` : "",
                          { shouldValidate: true }
                        );
                      }}
                    />
                  )}
                />
                {profileErrors.pickupAddress && (
                  <span className="text-red-500 text-sm">{tv(profileErrors.pickupAddress.message)}</span>
                )}
              </div>
            </div>

            <div className={styles.inputs}>
              <EmailChange
                currentEmail={sessionUser?.email ?? ""}
                account={emailAccount}
                onChanged={onEmailChanged}
              />
            </div>

            <div className={styles.inputs}>
                <label id="languageLabel">{t("language")}</label>
                <Controller
                  control={controlProfile}
                  name="locale"
                  render={({ field }) => (
                    <div className={styles.languageToggle} role="group" aria-labelledby="languageLabel">
                      {(["fr", "en"] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          aria-pressed={field.value === lang}
                          className={field.value === lang ? styles.languageActive : undefined}
                          onClick={() => field.onChange(lang)}
                        >
                          {t(lang === "fr" ? "languageFr" : "languageEn")}
                        </button>
                      ))}
                    </div>
                  )}
                />
              </div>

            {/* Courriel de facturation, sur toute la largeur */}
            <div className={styles.inputs}>
              <div id="billingEmailHint" className={styles.hint}>
                <label>{t("billingInfos")}</label>
                <br />
                <p>{t(`billingEmailHint.${billingContext}`, { email: sessionUser?.email ?? "" })}</p>
              </div>

              <label htmlFor="billingEmail">{t("billingEmail")}</label>
              <input
                id="billingEmail"
                {...registerProfile("billingEmail")}
                type="email"
                autoComplete="email"
                placeholder={sessionUser?.email ?? ""}
                aria-invalid={!!profileErrors.billingEmail}
                aria-describedby="billingEmailHint"
                className="w-full px-3 py-2 border rounded"
              />
              {profileErrors.billingEmail && (
                <span className="text-red-500 text-sm">{tv(profileErrors.billingEmail.message)}</span>
              )}
            </div>

            {/* Adresse de facturation, sur toute la largeur */}
            <div className={styles.inputs}>
              <label htmlFor="billingAddress" className="block text-sm font-medium">{t("billingAddress")}</label>
              <Controller
                control={controlProfile}
                name="billingAddress"
                render={({ field }) => (
                  <AddressAutocomplete
                    id="billingAddress"
                    value={field.value ?? ""}
                    inputRef={field.ref}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    aria-invalid={!!profileErrors.billingAddress}
                  />
                )}
              />
              {profileErrors.billingAddress && (
                <span className="text-red-500 text-sm">{tv(profileErrors.billingAddress.message)}</span>
              )}
            </div>

            <div className={styles.accountStatus}>
              {sessionUser?.role === "groupAdmin" ? <span className={styles.role}>{t("roleAdmin")}</span> : <span className={styles.role}>{t("roleUser")}</span>}
              {sessionUser?.groupStatus === "SOLO" && <span className={styles.solo}>{t("solo")}</span>}
              {sessionUser?.groupStatus === "PENDING" && <span className={styles.pending}>{t("pendingGroup")}</span>}
              {sessionUser?.groupStatus === "JOINED" && <span className={styles.joined}>{sessionUser?.groupName}</span>}
            </div>

            <div className={styles.btnSave}>
              <button type="submit" disabled={saveDisabled}>
                {addressesStatus === "loading" ? t("loading") : isLoading ? t("saving") : t("saveProfile")}
              </button>
            </div>
          </form>

          <h3 className="text-xl font-semibold mb-4">{t("changePassword")}</h3>

          {passwordSuccess && (
            <div className="mb-4 p-3 bg-green-100 text-green-700 rounded">{passwordSuccess}</div>
          )}

          {passwordError && (
            <p role="alert" className={styles.formError}>{passwordError}</p>
          )}

          <form onSubmit={handleSubmitPassword(onSubmitPassword)} className="space-y-4">
            <div className={styles.formGroup}>
              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("currentPassword")}</label>
                <input {...registerPassword("currentPassword")} type="password" autoComplete="current-password" className="w-full px-3 py-2 border rounded" />
                {passwordErrors.currentPassword && (
                  <span className="text-red-500 text-sm">{tv(passwordErrors.currentPassword.message)}</span>
                )}
              </div>
            </div>

            <div className={styles.formGroup}>
              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("newPassword")}</label>
                <input {...registerPassword("newPassword")} type="password" autoComplete="new-password" className="w-full px-3 py-2 border rounded" />
                {passwordErrors.newPassword && (
                  <span className="text-red-500 text-sm">{tv(passwordErrors.newPassword.message)}</span>
                )}
              </div>

              <div className={styles.inputs}>
                <label className="block text-sm font-medium">{t("confirmPassword")}</label>
                <input {...registerPassword("confirmPassword")} type="password" autoComplete="new-password" className="w-full px-3 py-2 border rounded" />
                {passwordErrors.confirmPassword && (
                  <span className="text-red-500 text-sm">{tv(passwordErrors.confirmPassword.message)}</span>
                )}
              </div>
            </div>

            <div className={styles.btnSave}>
              <button type="submit" disabled={isLoading}>
                {isLoading ? t("saving") : t("updatePassword")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}