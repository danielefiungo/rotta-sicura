import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-700.css';
import './stile.css';
import { App } from './ui/app.ts';

// Le targhette della scena sono disegnate su canvas: servono i caratteri già pronti.
const caratteri = Promise.all(['700 20px Andika', '400 20px Andika', '700 20px "Baloo 2"', '800 20px "Baloo 2"'].map((f) => document.fonts.load(f)));
const attesa = new Promise((r) => setTimeout(r, 2500));
void Promise.race([caratteri, attesa]).catch(() => {}).then(() => new App(document.getElementById('app')!));
