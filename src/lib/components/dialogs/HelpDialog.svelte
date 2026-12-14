<script lang="ts">
  /** Guida rapida e informazioni sull'app. */
  import { app } from '../../state/app.svelte';
  import Modal from './Modal.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const mod = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl';
</script>

<Modal title="Guida rapida — NetSketch {app.appVersion}" {onclose} width={640}>
  <h3>Generare una verifica</h3>
  <p>Imposta i parametri a sinistra e premi <strong>Genera</strong>. Con lo stesso seed e gli stessi parametri la topologia è sempre identica: annota il seed per rigenerare la verifica, oppure cambialo per ottenere file diversi. Finché non modifichi a mano la topologia, l'anteprima segue i parametri in tempo reale.</p>

  <h3>Modificare a mano</h3>
  <ul>
    <li><strong>Trascina</strong> router, card, PC e riquadri delle aree: cavi ed etichette seguono. Una LAN porta con sé i suoi PC, un'area tutte le sue LAN.</li>
    <li><strong>Palette</strong>: scegli Router, LAN o PC e fai clic sul foglio. Con lo strumento LAN fai clic su un router per creare una LAN già collegata; con lo strumento PC fai clic su una LAN.</li>
    <li><strong>Collegare</strong>: trascina la maniglia blu «+» dell'elemento selezionato (o usa lo strumento Collega) su un altro elemento. Router–router crea un dominio di collegamento /30.</li>
    <li><strong>Doppio clic</strong> (o pressione prolungata sul touch) per rinominare; sulla parte alta della card LAN modifica minIP; sulle etichette dei cavi rinomina l'interfaccia.</li>
    <li><strong>Pannello proprietà</strong>: router della LAN, area (supernet), interfacce, colore delle aree.</li>
    <li>Due dita o {mod}+rotellina per lo zoom, trascina lo sfondo per spostare la vista.</li>
  </ul>

  <h3>Scorciatoie</h3>
  <table>
    <tbody>
      <tr><td>{mod}+Z / {mod}+{mod === '⌘' ? '⇧Z' : 'Y'}</td><td>Annulla / Ripristina</td></tr>
      <tr><td>{mod}+N, O, S, ⇧S</td><td>Nuovo, Apri, Salva, Salva con nome</td></tr>
      <tr><td>{mod}+G</td><td>Genera</td></tr>
      <tr><td>{mod}+L</td><td>Riordina layout</td></tr>
      <tr><td>{mod}+E</td><td>Esporta</td></tr>
      <tr><td>{mod}+P</td><td>Esporta PDF con soluzione</td></tr>
      <tr><td>{mod}+⇧D</td><td>Mostra/nascondi la soluzione</td></tr>
      <tr><td>V, R, L, P, C</td><td>Strumenti: seleziona, router, LAN, PC, collega</td></tr>
      <tr><td>Frecce (⇧ = 1 px)</td><td>Sposta la selezione</td></tr>
      <tr><td>Canc</td><td>Elimina la selezione</td></tr>
      <tr><td>Invio</td><td>Rinomina l'elemento selezionato</td></tr>
    </tbody>
  </table>

  <h3>Regole di calcolo</h3>
  <p>{app.solution.strategy}</p>
  <p class="hint">NetSketch funziona interamente offline. I progetti si salvano in file <code>.topo</code> (JSON); ogni minuto una copia di recupero viene salvata automaticamente.</p>
</Modal>

<style>
  h3 {
    margin: 16px 0 6px;
    font-size: 14px;
  }
  h3:first-child {
    margin-top: 0;
  }
  p,
  li {
    line-height: 1.5;
  }
  ul {
    padding-left: 18px;
  }
  table {
    border-collapse: collapse;
  }
  td {
    padding: 3px 14px 3px 0;
  }
  td:first-child {
    font-family: var(--mono);
    font-size: 12px;
    white-space: nowrap;
  }
</style>
