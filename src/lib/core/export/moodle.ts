/**
 * Esportazione in formato XML Moodle: domande a risposta aperta (essay).
 *
 * L'immagine della topologia è INCORPORATA in base64 nel tag <file> e richiamata
 * con @@PLUGINFILE@@: gli studenti in Safe Exam Browser non possono aprire link
 * esterni, quindi nulla deve essere collegato. La soluzione va in <graderinfo>,
 * visibile solo al docente durante la valutazione.
 */
import { esc } from '../render/svg';

export interface MoodleQuestion {
  /** Nome della domanda nel deposito delle domande. */
  name: string;
  /** Testo della traccia in HTML (può contenere {immagine} dove va la figura). */
  html: string;
  /** PNG in base64 (senza prefisso data:). */
  imageBase64: string;
  imageName: string;
  /** Larghezza di visualizzazione dell'immagine in pixel (dimensione 1x). */
  imageWidth: number;
  /** Soluzione in HTML per il valutatore. */
  graderHtml: string;
  defaultGrade?: number;
}

export const DEFAULT_QUESTION_TEXT =
  '<p>Data la topologia in figura e la rete di partenza <strong>{rete}</strong>:</p>\n' +
  '{immagine}\n' +
  '<ol>\n' +
  '<li>con la tecnica VLSM calcola per ogni dominio di broadcast l’indirizzo di rete, il prefisso, la subnet mask decimale, il primo e l’ultimo host e il broadcast, rispettando il numero minimo di indirizzi host indicato (minIP); i domini di collegamento tra router richiedono 2 indirizzi;</li>\n' +
  '<li>accorpa le reti di ciascuna area in un’unica supernet;</li>\n' +
  '<li>assegna gli indirizzi IP alle interfacce dei router e indica la configurazione di un PC per ogni LAN (IP, subnet mask, gateway);</li>\n' +
  '<li>scrivi la tabella di instradamento di ciascun router usando le rotte accorpate.</li>\n' +
  '</ol>';

/** Racchiude il testo in CDATA gestendo l'eventuale sequenza di chiusura. */
export function cdata(s: string): string {
  return `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

/** Sostituisce i segnaposto {rete} e {immagine} nel testo della traccia. */
export function fillTemplate(template: string, vars: { rete: string; imageName: string; imageWidth: number; alt: string }): string {
  const img = `<p><img src="@@PLUGINFILE@@/${encodeURIComponent(vars.imageName)}" alt="${esc(vars.alt)}" width="${Math.round(vars.imageWidth)}" style="max-width:100%;height:auto"></p>`;
  const withImage = template.includes('{immagine}') ? template.replace(/\{immagine\}/g, img) : `${template}\n${img}`;
  return withImage.replace(/\{rete\}/g, esc(vars.rete));
}

function questionXml(q: MoodleQuestion): string {
  return [
    '  <question type="essay">',
    `    <name><text>${esc(q.name)}</text></name>`,
    '    <questiontext format="html">',
    `      <text>${cdata(q.html)}</text>`,
    `      <file name="${esc(q.imageName)}" path="/" encoding="base64">${q.imageBase64}</file>`,
    '    </questiontext>',
    '    <generalfeedback format="html"><text></text></generalfeedback>',
    `    <defaultgrade>${q.defaultGrade ?? 10}</defaultgrade>`,
    '    <penalty>0</penalty>',
    '    <hidden>0</hidden>',
    '    <idnumber></idnumber>',
    '    <responseformat>editor</responseformat>',
    '    <responserequired>1</responserequired>',
    '    <responsefieldlines>20</responsefieldlines>',
    '    <minwordlimit></minwordlimit>',
    '    <maxwordlimit></maxwordlimit>',
    '    <attachments>0</attachments>',
    '    <attachmentsrequired>0</attachmentsrequired>',
    '    <maxbytes>0</maxbytes>',
    '    <filetypeslist></filetypeslist>',
    `    <graderinfo format="html"><text>${cdata(q.graderHtml)}</text></graderinfo>`,
    '    <responsetemplate format="html"><text></text></responsetemplate>',
    '  </question>',
  ].join('\n');
}

/**
 * File XML completo. Tutte le domande finiscono nella stessa categoria, pronta
 * per essere usata con la «domanda casuale» di Moodle.
 */
export function buildMoodleXml(questions: MoodleQuestion[], category: string): string {
  const cat = category.trim() ? `$course$/top/${category.trim()}` : '$course$/top/NetSketch';
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<quiz>',
    '  <question type="category">',
    `    <category><text>${esc(cat)}</text></category>`,
    '    <info format="html"><text></text></info>',
    '  </question>',
    ...questions.map(questionXml),
    '</quiz>',
    '',
  ].join('\n');
}
