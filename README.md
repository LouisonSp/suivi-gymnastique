# Suivi gymnastique EPS

Application web de suivi des élèves en gymnastique scolaire.

Chaque élève valide son niveau (1 à 4) sur **cinq familles** :

- Rotations avant
- Rotations arrière
- Renversements
- Sauts
- Franchissement

Fonctionne sur **PC, tablette et téléphone**. Tous les navigateurs ouverts sur la même application voient les cases cochées **en temps réel**.

## Fonctionnement

- Un serveur unique stocke la progression (`data/state.json`).
- Chaque modification (niveau, élève, classe) est enregistrée tout de suite.
- Les autres postes se mettent à jour via WebSocket, sans recoupage manuel.
- Le bouton **Enregistrer** force une sauvegarde (utile avant de fermer).
- À la réouverture, le dernier fichier enregistré est rechargé.
- **Exporter CSV** pour Excel / Pronote-friendly.
- **Exporter / Importer JSON** pour sauvegarder ou restaurer un cycle.

Sur un niveau déjà validé, un second clic retire ce niveau (et uniquement celui-ci si c’est le plus haut). Cocher le niveau 3 valide aussi 1 et 2.

## Lancer en local (même Wi-Fi)

Prérequis : [Node.js 18+](https://nodejs.org/).

```bash
npm install
npm start
```

Puis ouvrir :

- Sur le PC serveur : [http://localhost:3000](http://localhost:3000)
- Sur les autres PC / tablettes **du même réseau Wi-Fi** : `http://ADRESSE-IP-DU-SERVEUR:3000`

Pour trouver l’adresse IP sous Windows : `ipconfig` (IPv4).  
Exemple : `http://192.168.1.24:3000`

Le pare-feu Windows peut demander d’autoriser Node.js sur le réseau privé : acceptez, sinon les tablettes n’atteindront pas le serveur.

## Déployer sur GitHub

1. Créez un dépôt GitHub (public ou privé).
2. Dans ce dossier :

```bash
git init
git add .
git commit -m "Suivi gymnastique EPS — première version"
git branch -M main
git remote add origin https://github.com/VOTRE-COMPTE/VOTRE-DEPOT.git
git push -u origin main
```

## Déployer sur Render

1. Compte [Render](https://render.com) + dépôt GitHub connecté.
2. **New → Web Service** → choisissez ce dépôt.
3. Réglages :
   - **Runtime** : Node
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
4. Créez le service. Render fournit une URL du type `https://suivi-gymnastique.onrender.com`.

Tous les PC (même hors Wi-Fi établissement) se synchronisent dès qu’ils ouvrent **cette même URL**.

### Données sur Render

Le plan gratuit a un disque **éphémère** : un redémarrage du service peut perdre `data/state.json`.

À faire en classe :

- **Enregistrer** + **Exporter JSON** en fin de séance.
- Au prochain cours, **Importer JSON** si besoin.

Pour garder les données entre redémarrages, ajoutez un **Persistent Disk** Render monté par exemple sur `/data`, puis dans les variables d’environnement :

```
DATA_DIR=/data
```

Le fichier `render.yaml` à la racine décrit déjà le service (plan free).

## Utilisation en cours

1. Créer les classes.
2. Ajouter les élèves.
3. Faire cocher (ou cocher avec eux) le niveau atteint dans chaque famille.
4. En fin d’heure : **Enregistrer**, éventuellement **Exporter CSV/JSON**.

## Structure

```
server.js          Serveur Express + Socket.IO + sauvegarde
public/            Interface (HTML/CSS/JS)
data/state.json    Fichier de progression (créé au premier enregistrement)
```

## Licence

MIT — usage libre en établissement scolaire.
