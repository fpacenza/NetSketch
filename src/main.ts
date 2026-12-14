/**
 * Punto d'ingresso. I font sono inclusi nel pacchetto (nessuna rete necessaria):
 * l'interfaccia e i disegni hanno lo stesso aspetto su ogni sistema operativo.
 */
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';

const app = mount(App, { target: document.getElementById('app')! });

export default app;
