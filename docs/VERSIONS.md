# Versions et retour en arrière

## Les versions gardées

| Version | Où la trouver | Contenu |
| --- | --- | --- |
| 1.0 | branche `sauvegarde/v1.0` (commit `3208b4b`) | L'appli telle qu'elle était en ligne le 28 novembre 2026 |
| 2.0 | pull request « Fiches PDF, enlèvement signé, délais et photos » | Fiche atelier, fiche d'enlèvement signée, suivi des délais, photos |

Tant que la pull request de la V2 n'est pas fusionnée, rien ne change : l'appli en ligne reste la V1.

## Revenir à la V1 après avoir accepté la V2

**Tout de suite, en 1 minute (sans toucher au code)**
1. Ouvre <https://console.firebase.google.com>, projet `fil-rouge-84049`, menu **Hosting**.
2. Dans **Historique des versions**, sur la version d'avant, menu **⋮** > **Rollback** (« Rétablir »).

L'ancienne appli est remise en ligne immédiatement. Attention : la prochaine fusion sur `main`
remettra en ligne le code de `main`.

**Pour de bon**
- Sur GitHub, ouvre la pull request de la V2 (onglet **Pull requests** > **Closed**) et clique **Revert**.
  GitHub prépare une pull request qui annule la V2 ; fusionne-la et la V1 est remise en ligne.
- Ou demande-le simplement dans le projet : « reviens à la version 1.0 ».

## Et les données ?

Rien n'est perdu dans un sens ni dans l'autre. La V1 ignore les nouvelles informations
(appareil, photos, signatures, réglages des délais) mais ne les efface pas : si tu reviens
ensuite à la V2, tu les retrouves.

Seule différence : les notifications de délai déjà placées dans Google Agenda restent dans
l'agenda « Interventions ». Tu peux les supprimer à la main si tu reviens à la V1.
