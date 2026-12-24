#!/bin/sh
# Dedicated development CA, for a loopback control plane only. Never replace an existing issuer.
set -eu
umask 077
dir="${1:?specify a new directory outside the repository}"
mkdir "$dir"
cd "$dir"
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -x509 -sha256 -days 3650 \
  -subj /CN=Fasrun-Local-Node-CA -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout ca.key -out ca.crt
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj /CN=localhost -keyout server.key -out server.csr
printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'subjectAltName=DNS:localhost,IP:127.0.0.1' 'extendedKeyUsage=serverAuth' 'keyUsage=critical,digitalSignature' > server.ext
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -days 365 -sha256 -set_serial 1 -extfile server.ext -out server.crt
rm server.csr server.ext
