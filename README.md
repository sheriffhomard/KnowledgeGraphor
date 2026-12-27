<div align="center">
  <img src="docs/assets/logo.jpg" alt="Logo KnowledgeGraphor" width="120" height="120" />

  <h1>🧠 KnowledgeGraphor</h1>
  <p><strong>Plateforme intelligente de gestion des connaissances orientée graphe (<em>graph-first</em>)</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-0.5.0-2563eb?style=flat-square" alt="Version 0.5.0" />
    <img src="https://img.shields.io/badge/React-19-087ea4?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Cytoscape.js-3.35-ea580c?style=flat-square" alt="Cytoscape.js" />
    <img src="https://img.shields.io/badge/FastAPI-Python_3.11+-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/Neo4j-5_Community-008cc1?style=flat-square&logo=neo4j&logoColor=white" alt="Neo4j 5" />
    <img src="https://img.shields.io/badge/PostgreSQL-Operational-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Redis-RQ_Worker-dc382d?style=flat-square&logo=redis&logoColor=white" alt="Redis" />
    <img src="https://img.shields.io/badge/Debian-.deb_v0.5.0-a81d33?style=flat-square&logo=debian&logoColor=white" alt="Paquet Debian .deb" />
  </p>

  <p>
    <a href="#-aperçu-de-linterface">Aperçu</a> •
    <a href="#-fonctionnalités-détaillées">Fonctionnalités</a> •
    <a href="#-modèle-de-graphe-neo4j">Modèle de graphe</a> •
    <a href="#-architecture-technique">Architecture</a> •
    <a href="#-installation--lancement">Installation</a> •
    <a href="#-première-release-debian-deb">Release .deb</a> •
    <a href="#-vérification--tests">Tests</a>
  </p>
</div>

---

## 🎯 Vision du projet

**KnowledgeGraphor** est une application de gestion des connaissances conçue pour les particuliers, les PME et les organisations souhaitant évoluer vers une plateforme d'intelligence documentaire d'entreprise.

Contrairement aux outils classiques centrés sur des dossiers ou des listes de fichiers, **le graphe est l'interface centrale** : chaque document, auteur, organisation, type documentaire, concept, entité, source, collection et extrait de preuve est représenté sous forme de nœud relié par des relations typées, traçables et validables.

> **Principes directeurs**
> - 🕸️ **Graph-first** : explorer visuellement le savoir et comprendre *pourquoi* deux éléments sont liés.
> - 🤖 **L'IA enrichit le graphe, elle ne le remplace pas** : aucune donnée inventée ; toutes les relations gardent leur origine, leur niveau de confiance et leurs preuves.
> - 🔒 **Zéro Cypher côté frontend** : l'interface consomme uniquement des contrats REST typés (`/api/v1/kg/*`).
> - 🧹 **Intégrité stricte** : un espace neuf démarre **vide** (zéro faux document, zéro fausse statistique, zéro vue prédéfinie inventée).
> - 🧱 **Monolithe modulaire & adoption progressive** : séparation nette entre interface, API, logique métier, stockage fichiers, base opérationnelle et graphe.

---

## 📸 Aperçu de l'interface

<div align="center">
  <img src="docs/assets/screenshot-graph-explorer.svg" alt="Capture d'écran illustrative de l'explorateur de graphe KnowledgeGraphor" width="100%" />
  <br />
  <sub><em>Illustration fidèle de l'interface Graph Explorer (thème clair cool-slate, couleurs et formes réelles de <code>KG_NODE_LABEL_REGISTRY</code> — données d'exemple uniquement).</em></sub>
</div>

---

## ✨ Fonctionnalités détaillées

### 🧭 Les 6 espaces de travail

| Icône | Route | Espace | Rôle |
| :---: | :---: | :--- | :--- |
| 📊 | `/` | **Dashboard** | Vue synthétique de l'espace de travail et accès rapides (états vides authentiques au démarrage). |
| 🕸️ | `/graph` | **Graph Explorer** | Cœur de l'application : exploration interactive du graphe de connaissances via Cytoscape.js. |
| 📄 | `/documents` | **Documents** | Importation, extraction, versionnement, métadonnées à 3 couches, collections et aperçu texte brut. |
| ✨ | `/ai` | **Knowledge AI** | *(Planifié)* Enrichissement IA indépendant du fournisseur (Ollama / API externes) et extraction sémantique. |
| 🔗 | `/relations` | **Relations** | Consultation et gestion du catalogue de relations entre entités. |
| ⚙️ | `/settings` | **Settings** | Santé/disponibilité (`health`/`ready`), file d'événements Outbox transactionnelle et matrice d'architecture. |

---

### 🕸️ Graph Explorer (Cœur visuel — Prompt 4)

L'explorateur repose sur une **architecture Cytoscape.js modulaire** (`src/components/graph/`), totalement découplée de Neo4j :

- 🗂️ **7 vues spécialisées sur un même modèle de graphe** :

| Vue (`viewMode`) | Onglet | Objectif principal | Mise en page par défaut |
| :--- | :--- | :--- | :---: |
| `global` | **Global** | Tous les 9 labels et 22 types de relations réunis. | `Force (CoSE)` |
| `document` | **Documents** | Documents, auteurs, types, collections, concepts, sources, doublons et preuves. | `Force (CoSE)` |
| `author` | **Authors** | Auteurs, relecteurs, approbateurs, organisations et domaines d'expertise. | `Concentric` |
| `organization` | **Organizations** | Organisations, membres, documents et dépendances. | `Force (CoSE)` |
| `document-type` | **Doc Types** | Taxonomie de classification liant les types aux documents et collections. | `Hierarchy` |
| `concept` | **Concepts** | Concepts, entités, définitions, preuves et experts. | `Force (CoSE)` |
| `provenance` | **Provenance** | Sources d'importation, lignage, dérivés, versions, doublons et preuves. | `Hierarchy` |

- 🎛️ **Filtrage côté serveur & performance** :
  - Filtres par **auteur**, **type de document**, **labels de nœuds**, **types de relations**, **origine** (`MANUAL`, `METADATA`, `RULE`, `AI`), **statut de validation** (`PROPOSED`, `VALIDATED`, `REJECTED`), **seuil de confiance** (`0.00` à `1.00`) et recherche textuelle.
  - **Chargement progressif** du voisinage : double-clic sur un nœud ou boutons *Expand / Collapse* avec profondeur configurable (`1` à `4` sauts).
  - **Pagination serveur** : limite configurable (`25` à `500`), compteur `totalMatchingNodes`, indicateur `truncated` et navigation *Précédent / Suivant*.
- 💾 **Vues sauvegardées** : enregistrez, rechargez ou supprimez vos combinaisons exactes de filtres, vue active et disposition (`data/saved-graph-views.json`, vide au départ avec protection anti-doublon).
- 🧭 **Navigation & analyse** :
  - Zoom, panoramique, ajustement à l'écran (*Fit*) et **export PNG**.
  - **Recherche du plus court chemin** entre deux nœuds (surlignage vert émeraude).
  - **Info-bulles sécurisées** (texte React brut, aucune injection HTML).
  - Conservation intelligente des positions lors des mises à jour topologiques.
- 🧾 **Panneaux contextuels intelligents (`NodeContextPanel`)** :
  - **Document** : format, taille, statut de traitement, version, langue, aperçu texte brut sécurisé, auteurs, type, collections, concepts, documents liés, sources et preuves.
  - **Concept** : description, concepts liés, documents qui le mentionnent, preuves et entités associées.
  - **Personne / Auteur** : organisations, documents rédigés, expertises et concepts liés.
  - **Actions directes** : bascule en un clic vers la vue spécialisée recommandée, création de relation validée par schéma, mise à jour du statut de provenance et suppression sécurisée (blocage si des liens manuels validés existent sauf confirmation `force`).
- ♿ **Accessibilité & robustesse** : onglets conformes ARIA (`role="tablist"`, `role="tab"`, `aria-selected`), états vides distincts (*graphe vide* vs *aucun résultat filtré*) et bannières d'erreur API explicites avec bouton **Retry**.

---

### 📄 Gestion documentaire & pipeline d'extraction (Prompt 2)

- **8 formats pris en charge nativement** :

| Format | Extraction réalisée |
| :---: | :--- |
| 📕 **PDF** | Texte page par page (`unpdf`), références de pages et détection OCR pour scans. |
| 📘 **DOCX** | Paragraphes, titres, tableaux et propriétés cœur (`jszip` + `fast-xml-parser`). |
| 📙 **PPTX** | Extraction diapositive par diapositive avec numérotation. |
| 📗 **XLSX** | Noms des feuilles, chaînes partagées et comptage de lignes. |
| 📊 **CSV** | Parseur RFC 4180 avec en-têtes et découpage en plages de lignes. |
| 🌐 **HTML** | Suppression sécurisée de `script`/`style`/`svg`/`template` (`node-html-parser`) + balises méta. |
| 📝 **Markdown** | Hiérarchie des titres et découpage par sections. |
| 📃 **TXT** | Découpage UTF-8 propre en segments (*chunks*) avec UUID stables. |

- 📤 **Import simple et par lot** (glisser-déposer, jusqu'à **12 fichiers** par lot, limite **25 Mo** par fichier).
- 🔐 **Déduplication SHA-256** : détecte automatiquement les doublons binaires exacts (blocage par défaut avec option d'override `allowDuplicate` créant un lien `DUPLICATE_OF`).
- 🗂️ **Versionnement immuable** : chaque version conserve son fichier original intact dans le stockage local cloisonné (`data/files`) protégé contre toute traversée de chemin (*path traversal*).
- 🏷️ **Métadonnées séparées en 3 couches** :
  1. `extracted` : extraites automatiquement (langue détectée EN/FR/ES/DE/IT/PT/NL, structure, comptages, indicateur OCR).
  2. `userProvided` : éditables par l'utilisateur (titre, résumé, auteurs, tags, type, collections) — préservées lors d'un retraitement.
  3. `aiGenerated` : réservées (`NOT_RUN`) pour les futures phases IA.
- ⚙️ **Traitement asynchrone explicite** :
  ```text
  UPLOADED ──► QUEUED ──► PROCESSING ──► EXTRACTED ──► COMPLETED
                                            └────────► FAILED (réessai idempotent)
  ```
- 🛡️ **Parsing sécurisé** : limites anti-bombe ZIP/XML, entités externes XML désactivées (`processEntities: false`), aperçu exclusivement en texte brut.

---

## 🕸️ Modèle de graphe Neo4j

### Les 9 labels de nœuds canoniques

| Label | Forme | Couleur | Propriétés uniques | Rôle |
| :--- | :---: | :---: | :--- | :--- |
| **Document** | Rectangle arrondi | `#1d4ed8` | `id` | Artefact documentaire synchronisé. |
| **Person** | Cercle | `#0f766e` | `id` | Auteur, relecteur, approbateur ou expert. |
| **Organization** | Hexagone | `#3730a3` | `id` | Entreprise, équipe, service ou institution. |
| **DocumentType** | Rectangle coupé | `#92400e` | `id`, `name` | Taxonomie de classification contrôlée. |
| **Concept** | Losange | `#6d28d9` | `id` | Sujet, norme, méthodologie ou terme clé. |
| **Entity** | Rectangle arrondi | `#0369a1` | `id` | Entité nommée (produit, système, règlement…). |
| **Source** | Étiquette | `#475569` | `id`, `sourceKey` | Canal d'origine / source d'importation. |
| **Collection** | Rectangle arrondi | `#0e7490` | `id`, `name` | Regroupement logique de documents. |
| **Evidence** | Rectangle coupé | `#64748b` | `id` | Extrait vérifiable (page, section, chunk). |

<details>
<summary><strong>🔗 Voir les 22 types de relations canoniques et la provenance</strong></summary>

<br />

- **Person (5)** : `AUTHORED`, `REVIEWED`, `APPROVED`, `MEMBER_OF`, `EXPERT_IN`
- **Document (12)** : `HAS_TYPE`, `MENTIONS`, `DEFINES`, `REFERENCES`, `DERIVED_FROM`, `VERSION_OF`, `REPLACES`, `DUPLICATE_OF`, `RELATED_TO`, `IMPORTED_FROM`, `IN_COLLECTION`, `HAS_EVIDENCE`
- **Knowledge (6 dont `RELATED_TO` partagée)** : `RELATED_TO`, `PART_OF`, `DEPENDS_ON`, `SAME_AS`, `SUPPORTS`, `IDENTIFIES`

Chaque relation porte **obligatoirement** :
- `id` (UUID v4)
- `origin` : `MANUAL` | `METADATA` | `RULE` | `AI`
- `confidence` : nombre flottant entre `0.0` et `1.0`
- `status` : `PROPOSED` | `VALIDATED` | `REJECTED`
- `createdAt`, `updatedAt` (horodatages ISO-8601 UTC)
- `evidenceIds` (liste d'UUID de nœuds `Evidence`)

</details>

---

## 🏗️ Architecture technique

```mermaid
flowchart LR
  UI["🖥️ Frontend React 19\nTypeScript · Tailwind v4\nCytoscape.js (0 Cypher)"] -->|REST JSON /api/v1/*| API["⚡ API Layer\nExpress (prévisualisation)\nFastAPI (cible Docker)"]
  API --> DOCS["📄 Documents & Pipeline\n8 extracteurs · SHA-256\n3 couches de métadonnées"]
  API --> KG["🕸️ Graph Service\n7 vues · Facettes · Pagination\nVues sauvegardées"]
  DOCS --> FS[("💾 Fichiers originaux\ndata/files (UUID)")]
  DOCS --> OP[("🐘 Opérationnel\nPostgreSQL / JSON atomique")]
  OP -->|Outbox transactionnelle\nidempotente (UUIDv5)| SYNC["🔄 Synchroniseur & Réconciliation\nBackoff · Journaux d'erreurs"]
  SYNC --> NEO[("🔵 Graphe\nNeo4j 5 Community\n(Cypher paramétré)")]
  DOCS --> WORKER["⏱️ Worker Async\nRedis + RQ / Queue locale"]
```

### ⚠️ Distinction honnête des environnements

| Couche | Runtime de prévisualisation (AI Studio / `.deb` autonome) | Stack de production cible (Docker Compose / Debian) |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite + Tailwind CSS + Cytoscape.js | Conteneur Nginx / Vite build |
| **API Backend** | Express + TypeScript (`dist/server.js`) | Python 3.11 + FastAPI + SQLAlchemy |
| **Données opérationnelles** | Stores JSON atomiques (`data/*.json`) | PostgreSQL + migrations Alembic (`0001`–`0003`) |
| **Graphe de connaissances** | Dépôt graphe embarqué (`data/knowledge-graph.json`) | Neo4j 5 Community (`127.0.0.1:7474/7687`) |
| **File asynchrone** | Worker local retryable | Redis + RQ worker |
| **Fichiers originaux** | Système de fichiers local cloisonné (`data/files`) | Volume persistant local |

---

## 📦 Première release Debian (`.deb`)

La première release empaquetée **`v0.5.0`** est disponible directement dans le dépôt :

- 📦 **Paquet** : [`releases/v0.5.0/knowledgegraphor_0.5.0_all.deb`](releases/v0.5.0/knowledgegraphor_0.5.0_all.deb)
- 🧾 **Empreintes** : [`releases/v0.5.0/SHA256SUMS`](releases/v0.5.0/SHA256SUMS)
- 📋 **Notes de version** : [`releases/v0.5.0/RELEASE_NOTES.md`](releases/v0.5.0/RELEASE_NOTES.md)
- 🛠️ **Script de build reproductible** : [`deploy/build-deb.sh`](deploy/build-deb.sh)

### Installer le `.deb` sur Debian / Ubuntu

```bash
# 1. Vérifier l'intégrité du paquet
cd releases/v0.5.0
sha256sum -c SHA256SUMS

# 2. Installer le paquet (Node.js >= 20 requis)
sudo apt install ./knowledgegraphor_0.5.0_all.deb

# 3. Lancer l'application
knowledgegraphor
# ou en service systemd :
sudo systemctl enable --now knowledgegraphor
```

Ouvrir ensuite 👉 **`http://localhost:3000`**

> **Contenu du paquet** : application frontend compilée (`dist/`), serveur bundle (`dist/server.js`), dépendances runtime de production (`node_modules` de production), icône/logo (`/usr/share/pixmaps/knowledgegraphor.jpg`), lanceur bureau (`.desktop`), service `systemd`, documentation complète (`/usr/share/doc/knowledgegraphor/`) et stockage des données utilisateur dans `/var/lib/knowledgegraphor/`.

---

## 🚀 Installation & lancement

### 1️⃣ Docker Compose (pile complète : PostgreSQL + Redis + Neo4j + FastAPI)

```bash
cp .env.docker.example .env
# Renseignez vos identifiants locaux dans .env avant de démarrer
docker compose up --build

# Appliquer les migrations PostgreSQL et Neo4j
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.graph.migrations.runner
```

- Frontend : `http://localhost:3000`
- Documentation OpenAPI : `http://localhost:8000/api/v1/docs`
- Santé / Disponibilité : `http://localhost:8000/api/v1/health` · `/api/v1/ready`

### 2️⃣ Développement local (Node.js 20+)

```bash
npm install
npm run dev
```

### 3️⃣ Reconstruire le paquet Debian `.deb`

```bash
npm run build
bash deploy/build-deb.sh
```

---

## 🔌 Surface API principale

<details>
<summary><strong>📚 Documents & Bibliothèque (<code>/api/v1/library/*</code>)</strong></summary>

- `GET /api/v1/library/documents` — Recherche et filtres (`query`, `format`, `status`, `collectionId`, `documentTypeId`)
- `POST /api/v1/library/documents` · `/batch` — Import simple ou par lot (détection doublon SHA-256)
- `GET /api/v1/library/documents/:id` — Détails, versions, chunks et jobs
- `PATCH /api/v1/library/documents/:id` — Édition des métadonnées `userProvided`
- `POST /api/v1/library/documents/:id/versions` — Ajout d'une nouvelle version
- `GET /api/v1/library/documents/:id/download` — Téléchargement du fichier original
- `POST /api/v1/library/documents/:id/reprocess` — Relance d'extraction idempotente
- `GET /api/v1/library/jobs/:jobId` · `POST .../retry` — Suivi et réessai de job
- `GET/POST/PATCH/DELETE /api/v1/library/collections` & `/types` — Gestion des collections et types

</details>

<details>
<summary><strong>🕸️ Graphe de connaissances (<code>/api/v1/kg/*</code> — zéro Cypher exposé)</strong></summary>

- `GET /api/v1/kg/schema` · `/status` — Schéma canonique, migrations, compteurs Outbox
- `GET /api/v1/kg/graph` — Requête filtrée (`viewMode`, `labels`, `relationshipTypes`, `origins`, `statuses`, `minConfidence`, `authorId`, `documentTypeId`, `focusNodeId`, `depth`, `limit`, `offset`, `q`)
- `GET /api/v1/kg/facets` — Auteurs et types réels avec compteurs
- `GET /api/v1/kg/nodes/:id/details` — Propriétés, connexions groupées, vue recommandée et aperçu documentaire
- `GET/POST/PATCH/DELETE /api/v1/kg/nodes` — CRUD et suppression sécurisée
- `GET /api/v1/kg/nodes/:id/neighborhood` — Traversée de voisinage (`depth` 1..4)
- `GET /api/v1/kg/paths` — Recherche du plus court chemin
- `POST/PATCH/DELETE /api/v1/kg/relationships` — Relations typées et validation de provenance
- `GET/POST/DELETE /api/v1/kg/views` — Vues sauvegardées
- `GET /api/v1/kg/outbox` · `POST /api/v1/kg/reconcile` — Supervision Outbox et réconciliation

</details>

---

## 🧪 Vérification & tests

```bash
npm run test:backend   # Tests Node/tsx : documents, extraction, graphe, vues, pagination
npm run test:frontend  # Tests React / Vitest : états vides, erreurs, retry, onglets
npm run lint           # Vérification TypeScript stricte (tsc --noEmit)
npm run format:check   # Formatage Prettier
npm run build          # Build Vite + bundle serveur Express
```

| Vérification (`v0.5.0`) | Résultat |
| :--- | :---: |
| Tests backend (`npm run test:backend`) | ✅ **29 / 29 réussis** (6 suites) |
| Tests frontend (`npm run test:frontend`) | ✅ **8 / 8 réussis** (5 fichiers) |
| TypeScript strict (`tsc --noEmit`) | ✅ **0 erreur** |
| Prettier (`npm run format:check`) | ✅ **Conforme** |
| Build production (`npm run build`) | ✅ **Réussi** |

---

## ⚠️ Limites connues & feuille de route

- Dans le sandbox AI Studio (sans Docker, PostgreSQL, Redis, Neo4j, `pip`, `pytest` ni `ruff`), l'application s'exécute via l'adaptateur Express + JSON atomique.
- `npm run lint:eslint` est temporairement bloqué en amont car `typescript-eslint` ne supporte pas encore TypeScript `7.0.2`.
- **Feuille de route** :
  - [ ] Module **Knowledge AI** indépendant du fournisseur (Ollama / API externes)
  - [ ] Base vectorielle **Qdrant** pour la recherche sémantique
  - [ ] Module **OCR** optionnel pour les PDF scannés

---

## 📚 Documentation

- 📘 [`CONTEXT.md`](CONTEXT.md) — État synthétique du projet, chemins clés et résultats de vérification
- 📝 [`CHANGELOG.md`](CHANGELOG.md) — Historique détaillé des versions (`0.1.0` → `0.5.0`)
- 🤝 [`CONTRIBUTING.md`](CONTRIBUTING.md) — Conventions de contribution
- 🏗️ [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Décisions d'architecture (`ADR-001` à `ADR-007`)
- 🕸️ [`docs/GRAPH_SCHEMA.md`](docs/GRAPH_SCHEMA.md) — Schéma graphe, vues spécialisées et pagination
- 💾 [`docs/NEO4J_BACKUP.md`](docs/NEO4J_BACKUP.md) — Sauvegarde, restauration et réconciliation Neo4j
- 📐 [`docs/adr/`](docs/adr/) — Enregistrements ADR individuels
