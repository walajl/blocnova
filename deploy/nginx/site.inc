# What both the http and the https server serve (blocnova.conf).
root /usr/share/nginx/html;
index index.html;

# Expo Router uses client-side routing, so unknown paths must fall through
# to index.html rather than 404 — otherwise a refresh on /interventions
# breaks.
location / {
    try_files $uri $uri.html $uri/ /index.html;
}

# Hashed bundles are immutable; the shell must never be cached or staff
# would keep running an old build after an update.
location /_expo/static/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
}
location = /index.html {
    add_header Cache-Control "no-store";
}

# Staff install from here: http://<server-ip>/app.apk
location = /app.apk {
    default_type application/vnd.android.package-archive;
    add_header Content-Disposition 'attachment; filename="blocnova.apk"';
}

# Each PC installs it once to trust https://<server-ip> (guide, « HTTPS »).
location = /blocnova-ca.crt {
    default_type application/x-x509-ca-cert;
    add_header Content-Disposition 'attachment; filename="blocnova-ca.crt"';
}

client_max_body_size 20m;
