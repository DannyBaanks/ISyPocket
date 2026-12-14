# ISyPocket — Sitio de documentación interactiva

Documentación visual e interactiva de **ISyPocket** construida con **React + Vite + Three.js + CSS**, sincronizada con los tokens de diseño de `Sources/Pocket/PocketTheme.swift` (Carbón `#121413`, Marfil `#F7F3EA`, Jade `#4CC79A` / `#1F7A5A`).

[Guía de la demo v3 y pruebas sin gastar cupo](GUIA.md)

## Desarrollo local

```bash
cd site
npm install
npm run dev
```

## Compilación para producción

```bash
npm run build
npm run preview
```

## Despliegue en Vercel

El directorio incluye [`vercel.json`](./vercel.json) listo para despliegue directo:

```bash
npx vercel --prod
```

O conectando el repositorio en Vercel con **Root Directory**: `site` y **Framework Preset**: `Vite`.
