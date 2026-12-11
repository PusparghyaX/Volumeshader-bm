# Volumeshader-bm

Lightweight, high-performance 3D volume visualization powered by a real-time raymarched Mandelbulb fractal.

Built for smooth interaction and low memory use — inspired by the visual style of CZnull and driven by the VSBM model.

## Features

- Real-time raymarched Mandelbulb fractal
- Orbit controls for free exploration
- Adaptive quality based on device performance
- Minimal memory footprint
- Smooth auto-rotation and responsive camera framing

## Tech stack

- React 19 + TypeScript
- Three.js (WebGL)
- Custom GLSL volume raymarching shaders
- Vite
- Tailwind CSS

## Getting started

```bash
# Install dependencies
npm install
# or
bun install

# Start the development server
npm run dev
```

Open the URL shown in the terminal (default: http://localhost:3000).

## Scripts

| Command           | Description                  |
|-------------------|------------------------------|
| `npm run dev`     | Start development server     |
| `npm run build`   | Production build             |
| `npm run preview` | Preview the production build |
| `npm run lint`    | Type-check with TypeScript   |
| `npm run clean`   | Remove build output          |

## Project structure

```
src/
  App.tsx                         # App shell
  components/VolumeViewport.tsx   # Three.js scene + controls
  shaders/volumeRaymarchShader.ts # Mandelbulb raymarching shader
  index.css
  main.tsx
public/                           # Static assets
```

## License

This project is private unless otherwise stated by the repository owner.
