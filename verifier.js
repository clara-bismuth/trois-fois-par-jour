#!/usr/bin/env node
// Vérifie les fichiers de contenu avant publication.
// Usage : node verifier.js [--liens]   (--liens teste aussi chaque URL)

const fs = require('fs')
const path = require('path')
const racine = __dirname
const testerLiens = process.argv.includes('--liens')
const testerWiki = process.argv.includes('--wikipedia')

let erreurs = 0, alertes = 0
const ko = m => { erreurs++; console.log('  ERREUR   ' + m) }
const hm = m => { alertes++; console.log('  à voir   ' + m) }

function lire(f) {
  try { return JSON.parse(fs.readFileSync(path.join(racine, f), 'utf8')) }
  catch (e) { ko(`${f} illisible : ${e.message}`); return null }
}

const CHAMPS = {
  'mots.json':     { cle: 'mot',   requis: ['mot', 'categorie', 'definition', 'exemple'] },
  'dates.json':    { cle: e => `${e.annee}|${e.evenement}`, requis: ['annee', 'evenement', 'contexte', 'recit'], conseille: ['wikipedia'] },
  'artistes.json': { cle: 'nom',   requis: ['nom', 'discipline', 'pays', 'epoque', 'oeuvre', 'presentation', 'bio'], conseille: ['wikipedia', 'oeuvres_cles'] },
}

const urls = new Set()
function relever(e, ou) {
  for (const champ of ['ecouter', 'voir', 'lire']) {
    for (const c of e[champ] || []) {
      // Une référence sans adresse est volontaire : la fiche l'affiche sans lien.
      if (c.url && !/^https:\/\//.test(c.url)) ko(`${ou} : lien ${champ} non sécurisé — ${c.url}`)
      else if (c.url && /google\.com\/search|bing\.com|duckduckgo|\/search\?/.test(c.url)) ko(`${ou} : lien de recherche interdit — ${c.url}`)
      else if (c.url) urls.add(c.url)
      if (!c.titre) ko(`${ou} : entrée ${champ} sans titre`)
    }
  }
}

console.log('\nFichiers de contenu\n')
const calendrier = {}
for (const [f, regle] of Object.entries(CHAMPS)) {
  const d = lire(f)
  if (!d) continue
  if (!Array.isArray(d)) { ko(`${f} doit être une liste`); continue }
  const vus = new Map()
  let cales = 0
  d.forEach((e, i) => {
    const ou = `${f} #${i + 1}`
    for (const c of regle.requis) {
      if (!e[c] || !String(e[c]).trim()) ko(`${ou} : champ « ${c} » manquant`)
    }
    for (const c of regle.conseille || []) {
      const v = e[c]
      if (!v || (Array.isArray(v) ? !v.length : !String(v).trim())) hm(`${ou} : champ « ${c} » conseillé, absent`)
    }
    const id = typeof regle.cle === 'function' ? regle.cle(e) : e[regle.cle]
    if (vus.has(id)) ko(`${ou} : doublon de « ${id} », déjà en #${vus.get(id) + 1}`)
    else vus.set(id, i)
    if (e.jour !== undefined) {
      if (!/^\d{2}-\d{2}$/.test(e.jour)) ko(`${ou} : champ « jour » doit être au format MM-JJ`)
      else {
        const [m, j] = e.jour.split('-').map(Number)
        if (m < 1 || m > 12 || j < 1 || j > 31) ko(`${ou} : jour « ${e.jour} » impossible`)
        cales++
        calendrier[f] = calendrier[f] || {}
        calendrier[f][e.jour] = (calendrier[f][e.jour] || 0) + 1
      }
    }
    if (e.recit && e.recit.length < 150) hm(`${ou} : récit très court (${e.recit.length} signes)`)
    if (e.bio && e.bio.length < 150) hm(`${ou} : biographie très courte (${e.bio.length} signes)`)
    relever(e, ou)
  })
  console.log(`  ${f.padEnd(14)} ${String(d.length).padStart(4)} entrées, ${cales} calées sur le calendrier`)
}

const rec = lire('histoires.json')
if (rec) {
  const l = rec.histoires || []
  const ids = new Set()
  l.forEach((x, i) => {
    const ou = `histoires #${i + 1}`
    for (const c of ['id', 'titre', 'accroche', 'recit', 'statut']) if (!x[c]) ko(`${ou} : champ « ${c} » manquant`)
    if (ids.has(x.id)) ko(`${ou} : identifiant « ${x.id} » en double`); else ids.add(x.id)
    if (x.statut && !(rec.statuts || {})[x.statut]) ko(`${ou} : statut « ${x.statut} » inconnu`)
    if (x.article && x.article.url) urls.add(x.article.url)
  })
  console.log(`  ${'histoires.json'.padEnd(14)} ${String(l.length).padStart(4)} histoires`)
}

// Couverture du calendrier pour les dates
const cal = calendrier['dates.json'] || {}
const jours = Object.keys(cal).length
if (jours) {
  const manquants = []
  for (let m = 1; m <= 12; m++) {
    const fin = new Date(2028, m, 0).getDate()
    for (let j = 1; j <= fin; j++) {
      const k = `${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`
      if (!cal[k]) manquants.push(k)
    }
  }
  console.log(`\nCalendrier des dates : ${jours} jours couverts sur 366`)
  if (manquants.length) hm(`${manquants.length} jours sans date : ${manquants.slice(0, 8).join(', ')}${manquants.length > 8 ? '…' : ''}`)
}

async function verifierLiens() {
  const liste = [...urls]
  console.log(`\nLiens à tester : ${liste.length}`)
  let morts = 0
  for (let i = 0; i < liste.length; i += 8) {
    const lot = liste.slice(i, i + 8)
    await Promise.all(lot.map(async u => {
      try {
        let r = await fetch(u, { method: 'HEAD', redirect: 'follow' })
        if (r.status === 405 || r.status === 403) r = await fetch(u, { method: 'GET', redirect: 'follow' })
        if (!r.ok) { morts++; ko(`lien mort (${r.status}) ${u}`) }
      } catch (e) { morts++; ko(`lien injoignable ${u}`) }
    }))
    process.stdout.write(`\r  testés ${Math.min(i + 8, liste.length)}/${liste.length}`)
  }
  console.log(`\n  liens morts : ${morts}`)
}

// Contrôle chaque entrée contre l'article réel de Wikipédia.
// À lancer depuis une machine qui a accès à fr.wikipedia.org.
async function intro(titre) {
  const u = 'https://fr.wikipedia.org/w/api.php?action=query&format=json&redirects=1'
    + '&prop=extracts&exintro=1&explaintext=1&titles=' + encodeURIComponent(titre)
  const r = await fetch(u, { headers: { 'User-Agent': 'trois-fois-par-jour/1.0 (verification)' } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const j = await r.json()
  const page = Object.values(j.query.pages)[0]
  if (!page || page.missing !== undefined) return null
  return { titre: page.title, texte: page.extract || '' }
}

function anneeDe(a) {
  const m = String(a).match(/\d{1,4}/)
  return m ? m[0] : null
}

async function verifierWikipedia() {
  const lots = [
    ['dates.json', e => e.wikipedia || e.evenement, e => `${e.annee} — ${e.evenement}`, true],
    ['artistes.json', e => e.wikipedia || e.nom, e => e.nom, false],
  ]
  for (const [f, titreDe, label, verifierAnnee] of lots) {
    const d = lire(f)
    if (!d) continue
    console.log(`\nWikipédia : ${f} (${d.length} entrées)`)
    let absents = 0, annees = 0
    for (let i = 0; i < d.length; i += 4) {
      await Promise.all(d.slice(i, i + 4).map(async e => {
        try {
          const a = await intro(titreDe(e))
          if (!a) { absents++; return ko(`article introuvable : « ${titreDe(e)} » pour ${label(e)}`) }
          if (verifierAnnee) {
            const an = anneeDe(e.annee)
            if (an && !a.texte.includes(an)) {
              annees++
              hm(`année ${e.annee} absente de l'intro de « ${a.titre} » pour ${label(e)}`)
            }
          }
        } catch (err) { hm(`vérification impossible pour ${label(e)} : ${err.message}`) }
      }))
      process.stdout.write(`\r  vérifiées ${Math.min(i + 4, d.length)}/${d.length}`)
      await new Promise(r => setTimeout(r, 120))
    }
    console.log(`\n  articles introuvables : ${absents} · années à revoir : ${annees}`)
  }
}

;(async () => {
  if (testerWiki) await verifierWikipedia()
  if (testerLiens) await verifierLiens()
  console.log(`\n${erreurs} erreur(s), ${alertes} point(s) à voir\n`)
  process.exit(erreurs ? 1 : 0)
})()
