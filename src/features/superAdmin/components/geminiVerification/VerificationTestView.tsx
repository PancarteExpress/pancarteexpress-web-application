"use client";

import { useState, useTransition } from "react";
import {
  pollCompletedTasksTestAction,
  type VerificationTestPoll,
} from "@/lib/optimoroute/server/verificationTest.actions";
import styles from "./VerificationTestView.module.css";

/* TEMPORAIRE — page de test de la vérification IA ; textes en dur, à retirer ensuite */

/** Au-delà, l'employé n'était probablement pas à l'adresse (seuil à valider avec l'équipe) */
const SUSPICIOUS_DISTANCE_METERS = 150;

type Task = VerificationTestPoll["tasks"][number];

interface PollEntry {
  id: number;
  at: Date;
  afterTag: string | null;
  poll: VerificationTestPoll;
}

/** utcTime d'OptimoRoute : ISO sans fuseau, en UTC */
function formatUtc(utcTime: string | null): string {
  if (!utcTime) return "—";
  const date = new Date(`${utcTime}Z`);
  if (Number.isNaN(date.getTime())) return utcTime;
  return date.toLocaleString("fr-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" });
}

function DistanceBadge({ meters }: { meters: number | null }) {
  if (meters === null) return <span className={`${styles.badge} ${styles.badgeUnknown}`}>Distance inconnue</span>;
  const suspicious = meters > SUSPICIOUS_DISTANCE_METERS;
  return (
    <span className={`${styles.badge} ${suspicious ? styles.badgeBad : styles.badgeOk}`}>
      {Math.round(meters)} m de l&apos;adresse{suspicious ? " — à vérifier" : ""}
    </span>
  );
}

function TaskCard({ task }: { task: Task }) {
  return (
    <article className={styles.task}>
      <header className={styles.taskHead}>
        <span className={styles.orderNo}>{task.orderNo}</span>
        {task.isOpenHouseRemoval && <span className={styles.pill}>Retrait visite libre</span>}
        <span className={styles.pill}>Statut : {task.status ?? "—"}</span>
        <span className={styles.pill}>Terminée : {formatUtc(task.completedAt)}</span>
        <DistanceBadge meters={task.distanceMeters} />
      </header>

      {task.error && <p className={styles.error}>{task.error}</p>}
      {task.note && <p className={styles.note}>Note : {task.note}</p>}

      {task.photos.length === 0 ? (
        <p className={styles.muted}>Aucune photo.</p>
      ) : (
        <div className={styles.photos}>
          {task.photos.map((photo, i) => (
            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer noopener" className={styles.photoLink}>
              {/* Lien CloudFront signé, temporaire : pas de next/image (domaine externe, pas d'optimisation voulue) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt={`Photo ${i + 1} de ${task.orderNo}`}
                className={styles.photo}
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            </a>
          ))}
        </div>
      )}

      <p className={styles.muted}>
        Numéro PE : {task.addressNumber} · id OptimoRoute : {task.optimoId ?? "—"}
      </p>
    </article>
  );
}

export function VerificationTestView() {
  const [tag, setTag] = useState<string | null>(null);
  const [entries, setEntries] = useState<PollEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const poll = () => {
    const afterTag = tag;
    startTransition(async () => {
      const result = await pollCompletedTasksTestAction(afterTag);
      if (!result.ok) {
        setError(result.error); // le tag n'avance pas : les mêmes événements seront relus
        return;
      }
      setError(null);
      setTag(result.poll.tag);
      setEntries((prev) => [{ id: Date.now(), at: new Date(), afterTag, poll: result.poll }, ...prev]);
    });
  };

  const reset = () => {
    setTag(null);
    setEntries([]);
    setError(null);
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Test — vérification des photos</h1>
      <p className={styles.muted}>
        Page temporaire. Lit les tâches terminées dans OptimoRoute (lecture seule). En local et sur la Preview,
        seules les tâches <code>TEST-PE-…</code> apparaissent.
      </p>

      <div className={styles.toolbar}>
        <button type="button" className={styles.button} onClick={poll} disabled={isPending}>
          {isPending ? "Lecture…" : tag ? "Lire les nouvelles tâches" : "Interroger OptimoRoute"}
        </button>
        <button type="button" className={styles.secondary} onClick={reset} disabled={isPending}>
          Recommencer depuis le début
        </button>
        <span className={styles.muted}>Tag : {tag ?? "aucun (premier appel)"}</span>
      </div>

      {error && <p className={styles.error}>Échec : {error}</p>}

      {entries.map((entry) => (
        <section key={entry.id} className={styles.entry}>
          <h2 className={styles.entryTitle}>
            {entry.at.toLocaleTimeString("fr-CA")} — {entry.poll.tasks.length} tâche(s) terminée(s),{" "}
            {entry.poll.raw.events.length} événement(s)
          </h2>
          {entry.poll.remainingEvents > 0 && (
            <p className={styles.error}>
              {entry.poll.remainingEvents} événement(s) restant(s) : cliquer de nouveau pour la suite.
            </p>
          )}

          {entry.poll.tasks.length === 0 ? (
            <p className={styles.muted}>Aucune nouvelle tâche terminée.</p>
          ) : (
            entry.poll.tasks.map((task) => <TaskCard key={task.optimoId ?? task.orderNo} task={task} />)
          )}

          <details className={styles.raw}>
            <summary>Réponse brute (after_tag : {entry.afterTag ?? "vide"})</summary>
            <pre>{JSON.stringify(entry.poll.raw, null, 2)}</pre>
          </details>
        </section>
      ))}
    </main>
  );
}