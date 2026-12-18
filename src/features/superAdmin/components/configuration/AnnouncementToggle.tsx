"use client";

import { useState, useTransition } from "react";
import { setAnnouncementVisibleAction } from "@/lib/siteSettings/server/siteSettings.actions";
import styles from "./AnnouncementToggle.module.css";

interface AnnouncementToggleProps {
  initialVisible: boolean;
}

export function AnnouncementToggle({ initialVisible }: AnnouncementToggleProps) {
  const [visible, setVisible] = useState(initialVisible);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const toggle = () => {
    const next = !visible;
    setError(null);
    startTransition(async () => {
      try {
        const res = await setAnnouncementVisibleAction(next);
        if (res.ok) setVisible(res.visible);
        else setError(res.error);
      } catch {
        setError("Le changement n'a pas pu être enregistré. Réessaie.");
      }
    });
  };

  return (
    <div className={styles.row}>
      <div className={styles.info}>
        <p className={styles.title}>Bande d&apos;annonce</p>
        <p className={styles.desc}>
          Affiche la bande bleue sous la barre du haut, sur toutes les pages du site.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>

      <span className={visible ? styles.statusOn : styles.statusOff}>
        {isPending ? "Enregistrement…" : visible ? "Visible" : "Masquée"}
      </span>

      <button
        type="button"
        role="switch"
        aria-checked={visible}
        aria-label="Bande d'annonce visible"
        className={`${styles.switch} ${visible ? styles.switchOn : ""}`}
        onClick={toggle}
        disabled={isPending}
      >
        <span className={styles.knob} />
      </button>
    </div>
  );
}