"use client";

import { useState, useTransition, type SyntheticEvent } from "react";
import { setAnnouncementTextAction } from "@/lib/siteSettings/server/siteSettings.actions";
import { ANNOUNCEMENT_MAX_LENGTH } from "@/lib/siteSettings/siteSettings.types";
import styles from "./AnnouncementToggle.module.css";

interface AnnouncementTextFormProps {
  initialFr: string;
  initialEn: string;
}

export function AnnouncementTextForm({ initialFr, initialEn }: AnnouncementTextFormProps) {
  const [saved, setSaved] = useState({ fr: initialFr, en: initialEn });
  const [fr, setFr] = useState(initialFr);
  const [en, setEn] = useState(initialEn);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const changed = fr.trim() !== saved.fr || en.trim() !== saved.en;

  const handleSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await setAnnouncementTextAction({ fr, en });
        if (res.ok) {
          setSaved({ fr: res.fr, en: res.en });
          setFr(res.fr);
          setEn(res.en);
          setMessage({ kind: "success", text: "Texte enregistré." });
        } else {
          setMessage({ kind: "error", text: res.error });
        }
      } catch {
        setMessage({ kind: "error", text: "Le texte n'a pas pu être enregistré. Réessaie." });
      }
    });
  };

  return (
    <form className={styles.textForm} onSubmit={handleSubmit}>
      <label className={styles.field}>
        <span>Texte en français</span>
        <input
          className={styles.input}
          type="text"
          value={fr}
          maxLength={ANNOUNCEMENT_MAX_LENGTH}
          placeholder="Fermeture des Fêtes du 24 décembre au 2 janvier"
          onChange={(e) => {
            setFr(e.target.value);
            setMessage(null);
          }}
        />
        <small className={styles.counter}>{fr.length} / {ANNOUNCEMENT_MAX_LENGTH}</small>
      </label>

      <label className={styles.field}>
        <span>Texte en anglais (facultatif)</span>
        <input
          className={styles.input}
          type="text"
          value={en}
          maxLength={ANNOUNCEMENT_MAX_LENGTH}
          placeholder="Holiday closure from December 24 to January 2"
          onChange={(e) => {
            setEn(e.target.value);
            setMessage(null);
          }}
        />
        <small className={styles.counter}>
          {en.length} / {ANNOUNCEMENT_MAX_LENGTH} · vide = le texte français s&apos;affiche aussi en anglais
        </small>
      </label>

      <div className={styles.actions}>
        <button type="submit" className={styles.saveButton} disabled={isPending || !changed}>
          {isPending ? "Enregistrement…" : "Enregistrer le texte"}
        </button>
        {message && (
          <p className={message.kind === "error" ? styles.error : styles.success} role={message.kind === "error" ? "alert" : "status"}>
            {message.text}
          </p>
        )}
      </div>

      {!saved.fr && <p className={styles.desc}>Sans texte français, la bande reste masquée même si elle est activée.</p>}
    </form>
  );
}