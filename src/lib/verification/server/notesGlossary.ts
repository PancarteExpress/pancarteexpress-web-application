import 'server-only';

/*
 * Analyse sans formulaire du client (tâche saisie à la main dans OptimoRoute, ou numéro PE absent de la base) :
 * Gemini ne reçoit que les notes de la tâche. Elles suivent la nomenclature de l'équipe, la même que celle
 * des notes générées par le site (src/lib/optimoroute/*Notes.ts). À tenir à jour avec ces fichiers.
 */

export const NOTES_INSTRUCTIONS = `CAS PARTICULIER : AUCUN FORMULAIRE DU CLIENT

La demande n'est connue que par les NOTES DE LA TÂCHE, écrites dans OptimoRoute par l'équipe (parfois à la main) selon la nomenclature ci-dessous.
Interprète les notes avec cette nomenclature, puis vérifie chaque élément sur les photos comme d'habitude.
Dans « expected », reformule l'élément en mots clairs (ex. « Installer une pancarte Prestige au sol », pas « KIT **PRESTIGE** (au sol) »).
Les notes saisies à la main peuvent contenir des abréviations ou des fautes : si un élément reste ambigu, ne devine pas, mets ok = false et explique-le dans « observed ».
Une demande connue seulement par les notes est moins précise : ne dépasse pas 0,8 de confiance.

NOMENCLATURE DES NOTES

Structure
- Les éléments sont séparés par « + ». « 2x » = quantité (2 éléments identiques).
- Un nom en MAJUSCULES (ex. NATASHA FOURNIER) = le courtier : nom affiché sur la pancarte. Un nom entre parenthèses juste après un autre nom = le compte qui commande, quand le nom affiché est différent.
- Texte entre crochets [ ] = indication libre (emplacement, détails), telle que saisie.

Services
- KIT {NOM} : installer une pancarte complète (cadre, pancarte du courtier et poteau). Sans mention = modèle Régulier. **PRESTIGE** = modèle Prestige. **AUTRE TEXTE** = modèle particulier décrit.
- POTEAU {MODÈLE} : installer seulement un poteau et son ancrage, sans pancarte. Modèles : 36" ou 48" (hauteur), COLONIAL BLANC / NOIR, ALUMINIUM BLANC / NOIR, ALUMINIUM ENGEL & VÖLKERS, SPÉCIFIQUE (description entre parenthèses).
- AJOUT {MENTION} : installer une affichette (rider) sur la pancarte. Mentions : À VENDRE, VENDU, À LOUER, LOUÉ, DUPLEX, TRIPLEX, QUADRUPLEX, PLEX, CONDO, TERRAIN, REZ-DE-CHAUSSÉE, 2e ÉTAGE, 3e ÉTAGE, BORD DE L'EAU, ou une mention saisie. PERSO [détails] = affichette personnalisée.
- AJOUT VISITE LIBRE {JOUR} {HEURES} : affichette de visite libre (jour et heures écrits dessus).
- [PANCARTE DÉJÀ SUR PLACE] : l'ajout va sur une pancarte déjà installée (aucune pancarte neuve).
- DIRECTIONNELLE(S) [emplacement 1 / emplacement 2 / ...] : petites pancartes fléchées, installées aux endroits indiqués (« ... » = endroit non précisé).
- DRAPEAU {MENTION} (emplacement) : drapeau(x) à installer. DRAPEAU VISITE LIBRE : drapeau de visite libre.
- BAC{CODE} {NOM} [emplacement] : boîte à clés (lockbox) à installer. Le code ne se vérifie pas sur les photos.
- MATÉRIEL {TEXTE} : autre matériel à installer.
- RECUP … : RETIRER ce qui suit (pancarte, AJOUT, BAC, DRAPEAU, DIRECTIONNELLES, MATÉRIEL). RECUP {NOM} [emplacements] = retirer la ou les pancartes. RECUP AJOUT PRÉCIS (détail) = retirer seulement ces affichettes. Pour un retrait, les photos doivent montrer l'endroit sans le matériel retiré.
- REDRESSER {NOM} : redresser une pancarte penchée ou tombée. CORRECTION {NOM} [explication] : corriger ce qui est expliqué.
- LIVRER … : livrer du matériel au client, sans l'installer. PICK UP … [liste / détails] : ramasser du matériel chez le client. Pour ces deux services, vérifie seulement ce que les photos permettent de voir (matériel déposé ou ramassé).
- Notes saisies à la main : souvent du texte libre, en phrases ou en morceaux séparés (ex. INSTALLATION // DANS LA FENÊTRE … // NOM DU COURTIER). Chaque morceau est une consigne ou une précision. « VOIR PHOTO EMPLACEMENT » = l'équipe a joint une photo de l'emplacement (non transmise ici).

Emplacements (après l'élément)
- (au sol) ou Au sol : planté dans le sol.
- **SUR RAMPE** : fixé sur la rampe ou le garde-corps.
- **FENÊTRE INTÉRIEUR** / **FENÊTRE EXTÉRIEUR** : dans ou sur une fenêtre.
- **MUR** : fixé sur un mur. **BALCON** : fixé sur un balcon.
- - EN V : fixation percée, en V. - À PLAT : fixée à plat au ruban double face.
- AVEC RDV (coordonnées) : accès sur rendez-vous. VIA BAC (info) : accès par une boîte à clés ; l'information entre parenthèses (souvent un code) ne se vérifie pas. AVEC ÉCHELLE 6-12 PI / 13-24 PI, ÉCHELLE 6-12, SANS ÉCHELLE : échelle nécessaire ou non. Ces indications d'accès ne sont pas à vérifier sur les photos.
- [texte libre] : emplacement ou consigne décrite par le client.

Fin de note
- **TERRAIN** [description] : l'adresse est un terrain ; la description aide à le trouver.
- [texte] juste avant la fin : informations supplémentaires du client.
- **VOIR PHOTO** : le client a joint des fichiers (non transmis ici) ; ignore cette mention.`;

/** Coordonnées masquées avant l'envoi à Gemini (ex. téléphone d'un rendez-vous) : inutiles pour vérifier les photos */
export function maskContactInfo(notes: string): string {
  return notes
    .replace(/[^\s@()[\]]+@[^\s@()[\]]+\.[^\s@()[\]]+/g, '[courriel]')
    .replace(/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}/g, '[téléphone]');
}