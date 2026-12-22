import * as z from 'zod';

/*
 * Réponses de get_events et get_completion_details (https://optimoroute.com/api/).
 * Schémas volontairement souples (looseObject, nullish) : on ne connaît pas encore les réponses réelles.
 * Les champs inconnus sont conservés, ce qui permet d'afficher la réponse brute sur la page de test.
 * À resserrer une fois les vraies réponses observées.
 */

/** Statut de fin « réussie » d'une tâche, dans les événements comme dans data.status */
export const OPTIMO_SUCCESS = 'success';

/** distanceToLocation : distance en mètres entre l'employé et l'adresse de la tâche */
const positionSchema = z.looseObject({
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  timestamp: z.number().nullish(),
  accuracy: z.number().nullish(),
  distanceToLocation: z.number().nullish(),
});

/** on_duty, off_duty, start_service, success, failed, rejected, start_route, end_route, start_time_changed */
export const optimoEventSchema = z.looseObject({
  event: z.string(),
  unixTimestamp: z.number().nullish(),
  utcTime: z.string().nullish(),
  localTime: z.string().nullish(),
  orderNo: z.string().nullish(),
  orderId: z.string().nullish(),
  /** Certains exemples de la doc utilisent « id » au lieu de « orderId » */
  id: z.string().nullish(),
  driverName: z.string().nullish(),
  position: positionSchema.nullish(),
});

export const optimoEventsResponseSchema = z.looseObject({
  success: z.boolean(),
  events: z.array(optimoEventSchema).default([]),
  tag: z.string().nullish(),
  remainingEvents: z.number().nullish(),
  code: z.string().nullish(),
  message: z.string().nullish(),
});

const timeSchema = z.looseObject({
  unixTimestamp: z.number().nullish(),
  utcTime: z.string().nullish(),
  localTime: z.string().nullish(),
});

/** URL temporaire (jeton inclus), valable au moins 5 jours selon la doc : à copier dans le Blob */
const imageSchema = z.looseObject({
  type: z.string().nullish(),
  url: z.string(),
});

const formSchema = z.looseObject({
  note: z.string().nullish(),
  signature: imageSchema.nullish(),
  images: z.array(imageSchema).nullish(),
});

/** status : unscheduled, scheduled, on_route, servicing, success, failed, rejected, cancelled */
const completionDataSchema = z.looseObject({
  status: z.string(),
  startTime: timeSchema.nullish(),
  startPosition: positionSchema.nullish(),
  endTime: timeSchema.nullish(),
  endPosition: positionSchema.nullish(),
  form: formSchema.nullish(),
  tracking_url: z.string().nullish(),
});

/** Une entrée par commande demandée ; data absent si success = false (ex. ERR_ORD_NOT_FOUND) */
export const optimoCompletionSchema = z.looseObject({
  orderNo: z.string().nullish(),
  id: z.string().nullish(),
  success: z.boolean(),
  code: z.string().nullish(),
  message: z.string().nullish(),
  data: completionDataSchema.nullish(),
});

export const optimoCompletionResponseSchema = z.looseObject({
  success: z.boolean(),
  orders: z.array(optimoCompletionSchema).default([]),
  code: z.string().nullish(),
  message: z.string().nullish(),
});

/** get_orders : la tâche telle que créée (par le site ou à la main) ; notes = notes de la tâche, pas celles du chauffeur */
const orderDataSchema = z.looseObject({
  orderNo: z.string().nullish(),
  id: z.string().nullish(),
  notes: z.string().nullish(),
});

/** Une entrée par tâche demandée ; data absent si success = false (ex. ERR_ORD_NOT_FOUND) */
export const optimoOrderSchema = z.looseObject({
  orderNo: z.string().nullish(),
  id: z.string().nullish(),
  success: z.boolean(),
  code: z.string().nullish(),
  message: z.string().nullish(),
  data: orderDataSchema.nullish(),
});

export const optimoOrdersResponseSchema = z.looseObject({
  success: z.boolean(),
  orders: z.array(optimoOrderSchema).default([]),
  code: z.string().nullish(),
  message: z.string().nullish(),
});

export type OptimoOrder = z.infer<typeof optimoOrderSchema>;
export type OptimoEvent = z.infer<typeof optimoEventSchema>;
export type OptimoCompletion = z.infer<typeof optimoCompletionSchema>;