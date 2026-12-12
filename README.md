# 🏀 Rotations Basket U11 (4 contre 4)

Outil web **100 % stateless côté serveur**, utilisable hors-ligne au gymnase et adapté au mobile, pour préparer et suivre les rotations d'un match U11 (6 périodes de 5 minutes, changements à 2 min 30 en P5 et P6).

## Fonctionnalités

- **100 % côté navigateur** : le calcul des rotations s'exécute localement en quelques millisecondes (aucune base de données, aucun compte, aucune donnée envoyée à un serveur).
- **Gestion multi-équipes (configurations)** :
  - Enregistrer plusieurs équipes nommées dans le navigateur (`localStorage` versionné) avec sauvegarde automatique du brouillon.
  - **Exporter / Importer des fichiers `.json`** (équipe unique ou sauvegarde complète de toute la bibliothèque).
  - **Partager par lien URL (`#cfg=...`)** : ouvrez une configuration sur votre téléphone ou envoyez-la à un coach adjoint (le fragment `#...` reste côté client et n'est jamais transmis au serveur).
- **Ergonomie mobile bord de terrain** :
  - Cartes de rotations sans défilement horizontal sur smartphone.
  - Chronomètre 5:00 sticky avec maintien de l'écran actif (*Wake Lock*), alerte visuelle + vibration/bip à 2:30 (P5/P6) et à 0:00.
  - Partage natif mobile (WhatsApp / SMS) et impression A4 sur 1 page.
  - Installable sur l'écran d'accueil (PWA + Service Worker hors-ligne).

## Lancer en local

### Option 1 — Serveur statique pur (recommandé, zéro dépendance)
```bash
python3 -m http.server 8000 -d src/static
```
Puis ouvrez `http://localhost:8000`.

### Option 2 — Via FastAPI (dev Python)
```bash
uv run uvicorn src.main:app --reload
```

## Déployer gratuitement sur GitHub Pages

Le dépôt inclut déjà le workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) qui publie automatiquement le dossier `src/static`.

1. Poussez le dépôt sur GitHub (branche `main`).
2. Dans GitHub, ouvrez **Settings → Pages**.
3. Dans **Build and deployment → Source**, sélectionnez **GitHub Actions**.
4. À chaque `git push` sur `main`, l'application est déployée en HTTPS sur `https://<votre-compte>.github.io/<nom-du-repo>/`.

> **Astuce mobile** : ouvrez l'URL sur votre smartphone puis choisissez *« Sur l'écran d'accueil »* (iOS Safari) ou *« Installer l'application »* (Android Chrome) pour l'utiliser comme une app native hors-ligne au gymnase.

## Tests

```bash
# Tests unitaires JS (solveur, stockage multi-configs, codec JSON & URL #cfg=...)
node --test tests/test_frontend.mjs

# Tests Python de référence (moteur + API locale)
uv run pytest
```
