"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { AdminVerification } from "@/lib/verification/server/verification.service";
import {
  analyzeVerificationAction,
  getVerificationPhotosAction,
  listVerificationsAction,
  type VerificationPhoto,
} from "@/lib/verification/server/verification.actions";
import { aiVerdictSchema } from "@/lib/verification/verdict.schema";
import styles from "./VerificationTestView.module.css";

/* TEMPORAIRE — section « gemini » du tableau de bord superAdmin ; textes en dur, à retirer ensuite */

/** Relecture de la base pendant que l'onglet est visible (le cron enregistre chaque minute) */
const REFRESH_MS = 30_000;

/** Au-delà, l'employé n'était probablement pas à l'adresse (seuil à valider avec l'équipe) */
const SUSPICIOUS_DISTANCE_METERS = 150;

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("fr-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  });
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

function AnalysisBadge({ verification }: { verification: AdminVerification }) {
  const { status, verdict } = verification;
  if (status === "DONE" && verdict === "PASS") return <span className={`${styles.badge} ${styles.badgeOk}`}>IA : conforme</span>;
  if (status === "DONE" && verdict === "FAIL") return <span className={`${styles.badge} ${styles.badgeBad}`}>IA : non conforme</span>;
  if (status === "DONE") return <span className={`${styles.badge} ${styles.badgeUnknown}`}>IA : incertain</span>;
  if (status === "ERROR") return <span className={`${styles.badge} ${styles.badgeBad}`}>IA : erreur</span>;
  return <span className={`${styles.badge} ${styles.badgeInfo}`}>Analyse IA : en attente</span>;
}

/** Résultat de l'IA : résumé, confiance et une ligne par critère (findings revalidé : colonne Json) */
function AnalysisDetails({ verification }: { verification: AdminVerification }) {
  const v = verification;
  if (v.status === "ERROR") return <p className={styles.error}>Erreur d&apos;analyse : {v.lastError ?? "inconnue"}</p>;
  if (v.status !== "DONE" || !v.summary) return null;

  const findings = aiVerdictSchema.shape.findings.safeParse(v.findings);
  return (
    <div className={styles.analysis}>
      <p className={styles.note}>
        {v.summary}
        {v.confidence !== null && <span className={styles.muted}> (confiance : {Math.round(v.confidence * 100)} %)</span>}
      </p>
      {findings.success && findings.data.length > 0 && (
        <ul className={styles.findings}>
          {findings.data.map((f, i) => (
            <li key={i} className={f.ok ? styles.findingOk : styles.findingBad}>
              <strong>{f.criterion}</strong> — demandé : {f.expected || "—"} · observé : {f.observed || "—"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VerificationCard({
  verification,
  photos,
  onAnalyze,
}: {
  verification: AdminVerification;
  /** undefined = liens pas encore reçus d'OptimoRoute */
  photos: VerificationPhoto[] | undefined;
  onAnalyze: (id: string) => Promise<void>;
}) {
  const v = verification;
  const [isAnalyzing, startAnalysis] = useTransition();
  const busy = isAnalyzing || v.status === "PROCESSING";

  return (
    <article className={styles.task}>
      <header className={styles.taskHead}>
        <span className={styles.orderNo}>{v.orderNo ?? "Sans numéro"}</span>
        {v.addressNumber === null && <span className={styles.pill}>Saisie manuellement dans OptimoRoute</span>}
        {v.isOpenHouseRemoval && <span className={styles.pill}>Retrait visite libre</span>}
        
        <span className={styles.pill}>Terminée : {formatDate(v.completedAt)}</span>
        
        <DistanceBadge meters={v.distanceMeters} />
        <AnalysisBadge verification={v} />
        <button
          type="button"
          className={styles.analyzeButton}
          disabled={busy}
          onClick={() => startAnalysis(() => onAnalyze(v.id))}
        >
          {busy ? "Analyse en cours…" : v.status === "DONE" ? "Réanalyser" : "Analyser"}
        </button>
      </header>

      <AnalysisDetails verification={v} />

      {v.fetchError && <p className={styles.error}>{v.fetchError}</p>}
            {v.orderNotes && (
        <p className={styles.note}>
          <strong>Notes de la tâche :</strong> {v.orderNotes}
        </p>
      )}
      {v.note && (
        <p className={styles.note}>
          <strong>Notes prises lors de l&apos;exécution du service :</strong> {v.note}
        </p>
      )}

      {v.photoCount === 0 || photos?.length === 0 ? (
        <p className={styles.muted}>Aucune photo.</p>
      ) : photos === undefined ? (
        <p className={styles.muted}>Chargement de {v.photoCount} photo(s)…</p>
      ) : (
        <div className={styles.photos}>
          {photos.map((photo, i) => (
            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer noopener" className={styles.photoLink}>
              {/* Lien CloudFront signé, temporaire : pas de next/image (domaine externe, pas d'optimisation voulue) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt={`Photo ${i + 1} de ${v.orderNo ?? "la tâche"}`}
                className={styles.photo}
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            </a>
          ))}
        </div>
      )}

      <p className={styles.muted}>
        Numéro PE : {v.addressNumber ?? "—"} · id OptimoRoute : {v.optimoId}
      </p>
    </article>
  );
}

export function VerificationTestView() {
  const [verifications, setVerifications] = useState<AdminVerification[] | null>(null);
  const [photos, setPhotos] = useState<Record<string, VerificationPhoto[]>>({});
  const [lastReadAt, setLastReadAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Tâches dont les liens de photos ont déjà été demandés : chaque tâche n'est demandée qu'une fois
  const requestedPhotoIds = useRef(new Set<string>());
  // Évite deux lectures en même temps (intervalle + retour sur l'onglet, double effet du mode strict)
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const list = await listVerificationsAction();
      if (!list.ok) {
        setError(list.error);
        return;
      }
      setError(null);
      setVerifications(list.verifications);
      setLastReadAt(new Date());

      const missing = list.verifications
        .filter((v) => v.photoCount > 0 && !requestedPhotoIds.current.has(v.optimoId))
        .map((v) => v.optimoId);
      if (missing.length === 0) return;

      missing.forEach((id) => requestedPhotoIds.current.add(id));
      const result = await getVerificationPhotosAction(missing);
      if (!result.ok) {
        missing.forEach((id) => requestedPhotoIds.current.delete(id)); // redemandées à la prochaine lecture
        setError(`Photos : ${result.error}`);
        return;
      }
      setPhotos((prev) => ({ ...prev, ...result.photos }));
    } finally {
      loading.current = false;
    }
  }, []);

    const analyze = useCallback(
    async (id: string) => {
      const result = await analyzeVerificationAction(id);
      if (!result.ok) setError(`Analyse : ${result.error}`);
      await load(); // affiche le verdict (ou l'erreur) enregistré en base
    },
    [load],
  );

  useEffect(() => {
    void load();

    // Pas de lecture quand l'onglet est caché (évite de réveiller Neon pour rien)
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const interval = setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [load]);

  return (
    <div className={styles.panel}>
      <p className={styles.muted}>
        Mise à jour automatique toutes les {REFRESH_MS / 1000} s · Dernière lecture :{" "}
        {lastReadAt ? lastReadAt.toLocaleTimeString("fr-CA") : "—"}
        {verifications && ` · ${verifications.length} tâche(s)`}
      </p>

      {error && <p className={styles.error}>Échec : {error}</p>}

      {verifications === null ? (
        <p className={styles.muted}>Chargement…</p>
      ) : verifications.length === 0 ? (
        <p className={styles.muted}>Aucune tâche terminée enregistrée pour l&apos;instant.</p>
      ) : (
        verifications.map((v) => (
          <VerificationCard key={v.id} verification={v} photos={photos[v.optimoId]} onAnalyze={analyze} />
        ))
      )}
    </div>
  );
}