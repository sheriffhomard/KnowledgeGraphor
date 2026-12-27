# KnowledgeGraphor `v0.5.0` — Première Release (Debian `.deb`)

Date : **2026-12-21 / 2026-12-27**

## Artefacts de la release

| Fichier | Description |
| :--- | :--- |
| `knowledgegraphor_0.5.0_all.deb` | Paquet Debian / Ubuntu autonome (`Node.js >= 20`) |
| `SHA256SUMS` | Empreinte de vérification SHA-256 du paquet `.deb` |

## Installation rapide (Debian / Ubuntu)

```bash
sha256sum -c SHA256SUMS
sudo apt install ./knowledgegraphor_0.5.0_all.deb
knowledgegraphor
# ou en service systemd :
sudo systemctl enable --now knowledgegraphor
```

Ouvrir ensuite : **`http://localhost:3000`**

## Contenu de cette première release (`v0.5.0`)

- 🎨 **Identité visuelle** : nouveau logo KnowledgeGraphor intégré dans l'application, la favicon, le README et le lanceur Debian (`.desktop` / `/usr/share/pixmaps/knowledgegraphor.jpg`).
- 🇫🇷 **Documentation en français** : `README.md` entièrement traduit et enrichi (badges, icônes, tableaux, diagramme Mermaid, capture d'écran vectorielle `docs/assets/screenshot-graph-explorer.svg`, `CONTEXT.md` et `CHANGELOG.md`).
- 🕸️ **Graph Explorer (Prompt 4)** : architecture modulaire Cytoscape.js, 7 vues spécialisées, filtrage côté serveur (auteur, type, provenance, confiance), profondeur progressive (`1..4`), pagination serveur, vues sauvegardées, recherche de plus court chemin, info-bulles sécurisées, panneaux contextuels `Document`/`Concept`/`Person`, et accessibilité ARIA (`tablist`/`tab`).
- 🔵 **Schéma Neo4j & Outbox (Prompt 3)** : 9 labels de nœuds, 22 types de relations avec provenance obligatoire, requêtes Cypher paramétrées, migrations versionnées, synchronisation Outbox idempotente et réconciliation.
- 📄 **Gestion documentaire (Prompt 2)** : import simple/batch de 8 formats (`PDF`, `DOCX`, `TXT`, `Markdown`, `HTML`, `XLSX`, `CSV`, `PPTX`), déduplication SHA-256, versionnement immuable, métadonnées à 3 couches, aperçu texte brut sécurisé et traitement asynchrone.

## Vérifications effectuées

- `npm run test:backend` : **29 / 29** réussis (6 suites)
- `npm run test:frontend` : **8 / 8** réussis (5 fichiers)
- `tsc --noEmit` : **0 erreur**
- `npm run format:check` : **conforme**
- `npm run build` : **réussi**
- Paquet `.deb` vérifié via `dpkg-deb --info` et `dpkg-deb --contents`

## Notes & limites connues

- Ce paquet `.deb` embarque le serveur Express autonome (`dist/server.js`) et ses dépendances runtime de production (stockage atomique local dans `/var/lib/knowledgegraphor` ou `~/.local/share/knowledgegraphor`). Les fichiers `docker-compose.yml`, `Dockerfile.frontend` et `.env.docker.example` sont également fournis dans `/opt/knowledgegraphor/` pour déployer la stack complète PostgreSQL / Redis / Neo4j / FastAPI.
- `npm run lint:eslint` reste bloqué en amont (incompatibilité `typescript-eslint` avec TypeScript `7.0.2`).
