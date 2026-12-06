# Application Android – Asperges 360

Coque minimale : une WebView plein écran qui ouvre le serveur de l'exploitation.
Aucune donnée n'est stockée dans le téléphone ; le serveur (voir `../README.md`) est indispensable.

Fonctions : adresse du serveur demandée au premier lancement (menu ⋮ → « Changer le serveur »),
sélecteur de fichiers pour les imports KML/KMZ/Excel, bouton retour, page d'erreur si le serveur est injoignable.

## Construire l'APK
1. Installer Android Studio (gratuit).
2. « Open » → choisir ce dossier `android/`, attendre la synchronisation Gradle.
3. Menu Build → Build Bundle(s) / APK(s) → Build APK(s).
4. Le fichier est dans `app/build/outputs/apk/debug/app-debug.apk` ; l'envoyer au téléphone et l'installer
   (autoriser « sources inconnues »).

## Limites connues
- **Non compilé ni testé** à ce jour (pas d'Android SDK dans l'environnement de développement).
- Pas de téléchargement de fichiers (exports CSV/KML) depuis l'application : à ajouter si nécessaire.
- `usesCleartextTraffic="true"` permet une adresse `http://IP` ; le passer à `false` dès qu'un HTTPS est en place.
- Pas d'icône personnalisée (icône Android par défaut).
