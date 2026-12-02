/* Alba · six example decks, one per subject. Each one is also a model of how a deck is written:
   "# title", then "## front" (a short question or term) and the back below it (the answer, kept short;
   LaTeX between $…$, $$…$$ on a line of its own for a displayed formula; **bold**, "- " lists).
   String.raw keeps the backslashes of LaTeX as they are (never write a dollar followed by { here). */

export const DECKS = {
  matematica: { subject: "Matematica", md: String.raw`# Matematica · algebra e funzioni

## Formula risolutiva di $ax^2 + bx + c = 0$ (con $a \neq 0$)
$$x_{1,2} = \frac{-b \pm \sqrt{\Delta}}{2a}, \qquad \Delta = b^2 - 4ac$$

## Che cosa dice il segno del discriminante $\Delta$?
- $\Delta > 0$: due soluzioni reali distinte
- $\Delta = 0$: due soluzioni reali coincidenti
- $\Delta < 0$: nessuna soluzione reale

## Quadrato di un binomio: $(a + b)^2$
$$a^2 + 2ab + b^2$$

## Scomponi la differenza di due quadrati $a^2 - b^2$
$$(a + b)(a - b)$$

## Coefficiente angolare della retta per $P_1(x_1, y_1)$ e $P_2(x_2, y_2)$
$$m = \frac{y_2 - y_1}{x_2 - x_1} \qquad (x_1 \neq x_2)$$
Se $x_1 = x_2$ la retta è verticale e $m$ non è definito.

## Identità fondamentale della goniometria
$$\sin^2\alpha + \cos^2\alpha = 1$$
vale per **ogni** angolo $\alpha$.

## Logaritmo di un prodotto: $\log_a(xy)$
$$\log_a(xy) = \log_a x + \log_a y$$
con $x > 0$, $y > 0$, $a > 0$ e $a \neq 1$.

## Derivata di $x^n$
$$\frac{d}{dx}\,x^n = n\,x^{n-1}$$
`},

  fisica: { subject: "Fisica", md: String.raw`# Fisica · meccanica

## Secondo principio della dinamica
$$\vec F = m\,\vec a$$
$\vec F$ è la **risultante** di tutte le forze che agiscono sul corpo.

## Il newton in unità fondamentali del SI
$$1\ \mathrm{N} = 1\ \mathrm{kg \cdot m/s^2}$$

## Legge oraria del moto uniformemente accelerato
$$x(t) = x_0 + v_0\,t + \tfrac{1}{2}\,a\,t^2$$

## Energia cinetica di un corpo di massa $m$ e velocità $v$
$$K = \tfrac{1}{2}\,m v^2$$

## Energia potenziale gravitazionale vicino alla superficie terrestre
$$U = m g h, \qquad g \approx 9{,}81\ \mathrm{m/s^2}$$
$h$ si misura da un livello di riferimento scelto da noi.

## Teorema dell'energia cinetica
Il lavoro **totale** fatto sul corpo è uguale alla variazione della sua energia cinetica:
$$L_{\text{tot}} = \Delta K$$

## Legge di gravitazione universale
$$F = G\,\frac{m_1 m_2}{r^2}, \qquad G \approx 6{,}67 \times 10^{-11}\ \mathrm{N\,m^2/kg^2}$$

## Quando si conserva la quantità di moto $\vec p = m\vec v$?
In un sistema **isolato**: la risultante delle forze esterne è nulla, quindi $\vec p_{\text{tot}}$ resta costante (per esempio negli urti).
`},

  storia: { subject: "Storia", md: String.raw`# Storia · dall'Unità alla Repubblica

## Quando nasce il Regno d'Italia?
**17 marzo 1861**: Vittorio Emanuele II viene proclamato re d'Italia.

## Che cos'è la spedizione dei Mille?
L'impresa di Garibaldi del **1860**: partiti da Quarto (Genova), i volontari sbarcano a Marsala e conquistano il Regno delle Due Sicilie.

## Quale evento fa scoppiare la Prima guerra mondiale?
L'attentato di **Sarajevo** (28 giugno 1914), in cui viene ucciso l'arciduca Francesco Ferdinando, erede al trono d'Austria-Ungheria.

## Quando entra in guerra l'Italia nel primo conflitto mondiale?
Il **24 maggio 1915**, contro l'Austria-Ungheria, dopo il Patto di Londra con l'Intesa.

## Che cos'è la marcia su Roma?
La mobilitazione dei fascisti del **28 ottobre 1922**: il re non firma lo stato d'assedio e affida a Mussolini l'incarico di formare il governo.

## Che cosa si decide il 2 giugno 1946?
Con un referendum gli italiani scelgono la **Repubblica** al posto della monarchia. Si elegge anche l'Assemblea Costituente, e le donne votano per la prima volta in un'elezione nazionale.

## Quando entra in vigore la Costituzione italiana?
Il **1º gennaio 1948**.

## Quando cade il muro di Berlino?
Il **9 novembre 1989**: è il simbolo della fine della Guerra fredda in Europa.
`},

  geografia: { subject: "Geografia", md: String.raw`# Geografia · Italia e mondo

## Qual è il fiume più lungo d'Italia?
Il **Po**, circa 650 km: nasce dal Monviso e sfocia nell'Adriatico con un delta.

## Qual è il lago più grande d'Italia?
Il **lago di Garda**, circa 370 km², tra Lombardia, Veneto e Trentino.

## Qual è la vetta più alta delle Alpi?
Il **Monte Bianco**, circa 4800 m, al confine tra Italia e Francia.

## Che cos'è la latitudine?
La distanza angolare di un punto dall'**equatore**, misurata lungo il meridiano: da 0° a 90° Nord o Sud.

## Che cos'è la longitudine?
La distanza angolare di un punto dal **meridiano di Greenwich**: da 0° a 180° Est o Ovest.

## Quanti gradi di longitudine corrispondono a un fuso orario?
$$\frac{360^\circ}{24\ \mathrm{h}} = 15^\circ \text{ all'ora}$$

## Quali sono le cinque regioni italiane a statuto speciale?
Valle d'Aosta, Trentino-Alto Adige, Friuli-Venezia Giulia, Sicilia, Sardegna.

## Quale stretto separa l'Europa dall'Africa?
Lo **stretto di Gibilterra**, tra Spagna e Marocco: collega il Mediterraneo all'Atlantico.

## Qual è la capitale dell'Australia?
**Canberra** (non Sydney, che è la città più popolosa).
`},

  chimica: { subject: "Chimica", md: String.raw`# Chimica · le basi

## Che cosa indica il numero atomico $Z$?
Il numero di **protoni** nel nucleo: individua l'elemento.

## Costante di Avogadro
$$N_A \approx 6{,}022 \times 10^{23}\ \mathrm{mol^{-1}}$$

## Che cos'è una mole?
La quantità di sostanza che contiene $N_A$ entità elementari (atomi, molecole, ioni…).

## Massa molare dell'acqua $\mathrm{H_2O}$
$$M = 2 \cdot 1{,}0 + 16{,}0 \approx 18\ \mathrm{g/mol}$$

## Bilancia la sintesi dell'acqua da idrogeno e ossigeno
$$\mathrm{2\,H_2 + O_2 \longrightarrow 2\,H_2O}$$

## Definizione di pH
$$\mathrm{pH} = -\log_{10}\,[\mathrm{H_3O^+}]$$
A 25 °C: pH < 7 acido, pH = 7 neutro, pH > 7 basico.

## Equazione di stato dei gas perfetti
$$pV = nRT, \qquad R \approx 8{,}314\ \mathrm{J/(mol \cdot K)}$$
$T$ in kelvin.

## Che cos'è un legame covalente?
Un legame in cui due atomi **condividono** una o più coppie di elettroni.
`},

  biologia: { subject: "Biologia", md: String.raw`# Biologia · la cellula e il DNA

## In quale organulo avviene la respirazione cellulare?
Nel **mitocondrio**, che produce gran parte dell'ATP della cellula.

## Equazione complessiva della fotosintesi
$$\mathrm{6\,CO_2 + 6\,H_2O \longrightarrow C_6H_{12}O_6 + 6\,O_2}$$
con l'energia della luce, nei **cloroplasti**.

## Procarioti ed eucarioti: la differenza principale
- **Procarioti** (batteri, archei): niente nucleo delimitato da membrana
- **Eucarioti** (piante, animali, funghi, protisti): nucleo e organuli con membrana

## Quali sono le basi azotate del DNA e come si appaiano?
Adenina, timina, citosina, guanina: **A–T** e **C–G**.

## Che cos'è un gene?
Un tratto di DNA che contiene l'informazione per costruire una proteina (o un RNA funzionale).

## Che cos'è un codone e quanti ce ne sono?
Una tripletta di nucleotidi dell'mRNA che corrisponde a un amminoacido o a un segnale di stop.
$$4^3 = 64 \text{ codoni}$$

## Mitosi e meiosi: che cosa producono?
- **Mitosi**: 2 cellule figlie diploidi, geneticamente identiche
- **Meiosi**: 4 cellule aploidi, geneticamente diverse (i gameti)

## Quanti cromosomi ha una cellula somatica umana?
**46**, cioè 23 coppie.
`},
};

/* The prompt to give an AI to get a deck in the right format (Italian: the decks are for Italian classes). */
export const AI_PROMPT = `Crea un mazzo di flashcards su «ARGOMENTO» per studenti di LIVELLO (es. seconda liceo scientifico), 12 carte.
Usa esattamente questo formato Markdown e non aggiungere altro testo:

# Titolo del mazzo

## Domanda o termine (fronte della carta, una riga)
Risposta (retro della carta): breve, al massimo 3 righe.

Regole:
- Ogni carta comincia con "## " seguito dal fronte.
- Le formule vanno in LaTeX tra $...$; una formula importante da sola su una riga tra $$...$$.
- Unità di misura in \\mathrm{...}, formule chimiche in \\mathrm{...} (es. $\\mathrm{H_2O}$).
- Usa **grassetto** per la parola chiave e "- " per gli elenchi.
- Una sola idea per carta.`;
