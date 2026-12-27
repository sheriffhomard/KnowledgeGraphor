#!/usr/bin/env bash
set -euo pipefail

# Build reproducible Debian (.deb) release package for KnowledgeGraphor.
# Usage: bash deploy/build-deb.sh [version]

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${1:-$(node -p "require('${ROOT_DIR}/package.json').version")}"
PKG_NAME="knowledgegraphor"
ARCH="all"
OUT_DIR="${ROOT_DIR}/releases/v${VERSION}"
STAGE_DIR="$(mktemp -d -t kg-deb-XXXXXX)"
PKG_ROOT="${STAGE_DIR}/${PKG_NAME}_${VERSION}_${ARCH}"

cleanup() {
  rm -rf "${STAGE_DIR}"
}
trap cleanup EXIT

echo "==> Building KnowledgeGraphor v${VERSION} Debian package..."

if [[ ! -f "${ROOT_DIR}/dist/server.js" || ! -f "${ROOT_DIR}/dist/index.html" ]]; then
  echo "==> dist/ missing — running npm run build..."
  (cd "${ROOT_DIR}" && npm run build)
fi

mkdir -p \
  "${OUT_DIR}" \
  "${PKG_ROOT}/DEBIAN" \
  "${PKG_ROOT}/opt/${PKG_NAME}/dist" \
  "${PKG_ROOT}/opt/${PKG_NAME}/node_modules" \
  "${PKG_ROOT}/opt/${PKG_NAME}/deploy" \
  "${PKG_ROOT}/usr/bin" \
  "${PKG_ROOT}/lib/systemd/system" \
  "${PKG_ROOT}/usr/share/pixmaps" \
  "${PKG_ROOT}/usr/share/applications" \
  "${PKG_ROOT}/usr/share/doc/${PKG_NAME}"

# Copy built frontend + bundled Express server
cp -a "${ROOT_DIR}/dist/." "${PKG_ROOT}/opt/${PKG_NAME}/dist/"
cp "${ROOT_DIR}/package.json" "${PKG_ROOT}/opt/${PKG_NAME}/package.json"
cp "${ROOT_DIR}/docker-compose.yml" "${PKG_ROOT}/opt/${PKG_NAME}/docker-compose.yml"
cp "${ROOT_DIR}/Dockerfile.frontend" "${PKG_ROOT}/opt/${PKG_NAME}/Dockerfile.frontend"
cp "${ROOT_DIR}/.env.example" "${PKG_ROOT}/opt/${PKG_NAME}/.env.example"
cp "${ROOT_DIR}/.env.docker.example" "${PKG_ROOT}/opt/${PKG_NAME}/.env.docker.example"
cp "${ROOT_DIR}/deploy/nginx.conf" "${PKG_ROOT}/opt/${PKG_NAME}/deploy/nginx.conf"

# Copy ONLY exact transitive runtime dependencies required by dist/server.js
echo "==> Collecting runtime production dependencies for dist/server.js..."
node -e '
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[1];
const destNm = process.argv[2];
const srcNm = path.join(root, "node_modules");
const seeds = ["express", "fast-xml-parser", "jszip", "node-html-parser", "unpdf", "zod"];
const visited = new Set();

function resolvePkgDir(name, fromDir) {
  const candidates = [];
  if (fromDir) candidates.push(path.join(fromDir, "node_modules", name));
  candidates.push(path.join(srcNm, name));
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "package.json"))) return c;
  }
  return null;
}

function walk(name, fromDir) {
  const dir = resolvePkgDir(name, fromDir);
  if (!dir) return;
  const rel = path.relative(srcNm, dir);
  if (visited.has(rel)) return;
  visited.add(rel);
  const target = path.join(destNm, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(dir, target, { recursive: true, dereference: true });
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf-8"));
  const deps = Object.keys(pkg.dependencies || {});
  for (const dep of deps) {
    walk(dep, dir);
  }
}

for (const seed of seeds) {
  walk(seed, null);
}
console.log("Copied", visited.size, "production dependency packages.");
' "${ROOT_DIR}" "${PKG_ROOT}/opt/${PKG_NAME}/node_modules"

# Copy logo & documentation
cp "${ROOT_DIR}/docs/assets/logo.jpg" "${PKG_ROOT}/usr/share/pixmaps/${PKG_NAME}.jpg"
cp "${ROOT_DIR}/README.md" "${PKG_ROOT}/usr/share/doc/${PKG_NAME}/README.md"
cp "${ROOT_DIR}/CONTEXT.md" "${PKG_ROOT}/usr/share/doc/${PKG_NAME}/CONTEXT.md"
cp "${ROOT_DIR}/CHANGELOG.md" "${PKG_ROOT}/usr/share/doc/${PKG_NAME}/CHANGELOG.md"
cp "${ROOT_DIR}/CONTRIBUTING.md" "${PKG_ROOT}/usr/share/doc/${PKG_NAME}/CONTRIBUTING.md"
cp -a "${ROOT_DIR}/docs" "${PKG_ROOT}/usr/share/doc/${PKG_NAME}/docs"

# Executable CLI launcher
cat <<'EOF' > "${PKG_ROOT}/usr/bin/${PKG_NAME}"
#!/usr/bin/env bash
set -euo pipefail

export NODE_ENV="${NODE_ENV:-production}"
export PORT="${PORT:-3000}"
export KG_DATA_DIR="${KG_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/knowledgegraphor}"

mkdir -p "${KG_DATA_DIR}"
echo "KnowledgeGraphor v__VERSION__ démarré sur http://localhost:${PORT} (données : ${KG_DATA_DIR})"
exec node /opt/knowledgegraphor/dist/server.js
EOF
sed -i "s/__VERSION__/${VERSION}/g" "${PKG_ROOT}/usr/bin/${PKG_NAME}"
chmod 0755 "${PKG_ROOT}/usr/bin/${PKG_NAME}"

# Systemd unit
cat <<'EOF' > "${PKG_ROOT}/lib/systemd/system/${PKG_NAME}.service"
[Unit]
Description=KnowledgeGraphor - Graph-First Knowledge Management
Documentation=file:///usr/share/doc/knowledgegraphor/README.md
After=network.target

[Service]
Type=simple
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=KG_DATA_DIR=/var/lib/knowledgegraphor
ExecStart=/usr/bin/knowledgegraphor
Restart=on-failure
RestartSec=5
WorkingDirectory=/opt/knowledgegraphor

[Install]
WantedBy=multi-user.target
EOF
chmod 0644 "${PKG_ROOT}/lib/systemd/system/${PKG_NAME}.service"

# Desktop launcher
cat <<'EOF' > "${PKG_ROOT}/usr/share/applications/${PKG_NAME}.desktop"
[Desktop Entry]
Name=KnowledgeGraphor
Comment=Gestion des connaissances orientée graphe
Exec=/usr/bin/knowledgegraphor
Icon=knowledgegraphor
Terminal=true
Type=Application
Categories=Office;Utility;Science;
EOF
chmod 0644 "${PKG_ROOT}/usr/share/applications/${PKG_NAME}.desktop"

# Debian control metadata
INSTALLED_KB="$(du -sk "${PKG_ROOT}/opt" "${PKG_ROOT}/usr" "${PKG_ROOT}/lib" | awk '{s+=$1} END {print s}')"
cat <<EOF > "${PKG_ROOT}/DEBIAN/control"
Package: ${PKG_NAME}
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Installed-Size: ${INSTALLED_KB}
Depends: nodejs (>= 20)
Maintainer: KnowledgeGraphor <sheriffhomard@gmail.com>
Homepage: https://github.com/knowledgegraphor/knowledgegraphor
Description: Graph-first Intelligent Knowledge Management platform
 Plateforme intelligente de gestion des connaissances orientee graphe
 (React 19, Cytoscape.js, gestion documentaire multi-formats,
 7 vues specialisees, filtrage serveur, vues sauvegardees et outbox).
 Ce paquet installe le runtime autonome Node.js/Express ainsi que la
 documentation et la configuration Docker Compose (PostgreSQL/Redis/Neo4j).
EOF
chmod 0644 "${PKG_ROOT}/DEBIAN/control"

# postinst script
cat <<'EOF' > "${PKG_ROOT}/DEBIAN/postinst"
#!/bin/sh
set -e
mkdir -p /var/lib/knowledgegraphor
chmod 0755 /var/lib/knowledgegraphor
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload >/dev/null 2>&1 || true
fi
echo ""
echo "KnowledgeGraphor a ete installe avec succes."
echo "  Lancer en mode utilisateur : knowledgegraphor"
echo "  Activer en service systemd : sudo systemctl enable --now knowledgegraphor"
echo "  Interface web              : http://localhost:3000"
echo ""
exit 0
EOF
chmod 0755 "${PKG_ROOT}/DEBIAN/postinst"

# prerm script
cat <<'EOF' > "${PKG_ROOT}/DEBIAN/prerm"
#!/bin/sh
set -e
if [ "$1" = "remove" ] && [ -d /run/systemd/system ]; then
  systemctl stop knowledgegraphor.service >/dev/null 2>&1 || true
  systemctl disable knowledgegraphor.service >/dev/null 2>&1 || true
fi
exit 0
EOF
chmod 0755 "${PKG_ROOT}/DEBIAN/prerm"

DEB_PATH="${OUT_DIR}/${PKG_NAME}_${VERSION}_${ARCH}.deb"
dpkg-deb --root-owner-group --build "${PKG_ROOT}" "${DEB_PATH}"

(cd "${OUT_DIR}" && sha256sum "${PKG_NAME}_${VERSION}_${ARCH}.deb" > SHA256SUMS)
echo "==> Package built: ${DEB_PATH}"
ls -lh "${DEB_PATH}"
