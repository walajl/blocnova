#!/usr/bin/env bash
# HTTPS on the hospital network, without internet: a certificate authority made here,
# for this server only, and a certificate for the server's address signed by it.
# The browser's live camera (webcam QR scan) only works over https.
#
#   bash deploy/scripts/certificat.sh 192.168.1.50
#
# Each PC trusts the authority once (deploy/www/blocnova-ca.crt, see the guide).
# Kept on a re-run; the server certificate is redone only if the address changed.
set -euo pipefail
IP="${1:?usage: certificat.sh <adresse IP du serveur>}"
cd "$(dirname "$0")/.."
mkdir -p certs www
umask 077

if [[ ! -f certs/ca.key ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 7300 \
    -subj "/O=BlocNova/CN=BlocNova autorite locale" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -keyout certs/ca.key -out certs/ca.crt 2>/dev/null
  echo "Autorité locale créée (certs/ca.crt, 20 ans)."
fi

if [[ -f certs/serveur.crt ]] && openssl x509 -in certs/serveur.crt -noout -text | grep -q "IP Address:$IP\b"; then
  echo "Certificat du serveur déjà fait pour $IP : conservé."
else
  openssl req -newkey rsa:2048 -nodes -sha256 -subj "/O=BlocNova/CN=$IP" \
    -keyout certs/serveur.key -out certs/serveur.csr 2>/dev/null
  printf 'subjectAltName=IP:%s\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' "$IP" > certs/ext.cnf
  # 10 years: nobody will be there to renew it. Chrome and Edge accept it from a
  # locally installed authority (their 398-day limit is for public ones).
  openssl x509 -req -in certs/serveur.csr -CA certs/ca.crt -CAkey certs/ca.key -CAcreateserial \
    -days 3650 -sha256 -extfile certs/ext.cnf -out certs/serveur.crt 2>/dev/null
  rm -f certs/serveur.csr certs/ext.cnf
  echo "Certificat du serveur fait pour $IP (10 ans)."
fi
# nginx's master process (root in its container) reads the key; the rest stays private.
chmod 644 certs/serveur.crt certs/ca.crt
cp certs/ca.crt www/blocnova-ca.crt
chmod 644 www/blocnova-ca.crt
