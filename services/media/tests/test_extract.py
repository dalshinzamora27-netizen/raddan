"""HU-12 and RNF-15: reader mode keeps the main text, as plain text."""

from app.domain.extract import extract_main_text

LONG = "La fotosíntesis es el proceso por el cual las plantas convierten la luz en energía química."

PAGE = f"""<!doctype html>
<html><head>
  <title>Fotosíntesis - Wikipedia</title>
  <meta property="og:title" content="Fotosíntesis">
  <script>alert('x')</script><style>p {{ color: red }}</style>
</head><body>
  <header><p>Menú principal con muchos enlaces para navegar por el sitio web completo.</p></header>
  <nav><p>Inicio · Portada · Contacto · Ayuda · Donaciones · Iniciar sesión en la página</p></nav>
  <article>
    <h1>Fotosíntesis</h1>
    <p>{LONG}[1]</p>
    <p>Corto.</p>
    <p>Ocurre en los <b>cloroplastos</b> y libera <a href="/o2">oxígeno</a> a la atmósfera[cita requerida].</p>
    <p>{LONG}</p>
    <div aria-hidden="true"><p>Texto oculto que no debe leerse porque está marcado como oculto.</p></div>
  </article>
  <aside><p>Publicidad: compra el mejor fertilizante del mercado con descuento hoy mismo.</p></aside>
  <footer><p>Todos los derechos reservados por la organización que publica este contenido.</p></footer>
</body></html>"""


def test_keeps_article_paragraphs_only() -> None:
    title, paragraphs = extract_main_text(PAGE)
    assert title == "Fotosíntesis"
    assert paragraphs == [
        LONG,
        "Ocurre en los cloroplastos y libera oxígeno a la atmósfera.",
    ]


def test_output_never_contains_markup() -> None:
    _, paragraphs = extract_main_text(PAGE)
    joined = " ".join(paragraphs)
    for fragment in ("<", ">", "alert", "color: red", "Publicidad", "Menú", "derechos"):
        assert fragment not in joined


def test_escaped_html_stays_inert_text() -> None:
    html = "<main><p>Un ejemplo de código: &lt;script&gt;robar()&lt;/script&gt; no debe ejecutarse nunca.</p></main>"
    _, paragraphs = extract_main_text(html)
    # It is plain text: the frontend renders it as text, so it can never run (RNF-15).
    assert paragraphs == ["Un ejemplo de código: <script>robar()</script> no debe ejecutarse nunca."]


def test_falls_back_to_body_and_title_tag() -> None:
    html = f"<html><head><title> Mi página </title></head><body><div><p>{LONG}</p></div></body></html>"
    assert extract_main_text(html) == ("Mi página", [LONG])


def test_detects_encoding_from_meta_when_bytes() -> None:
    html = f'<html><head><meta charset="iso-8859-1"></head><body><p>{LONG}</p></body></html>'
    _, paragraphs = extract_main_text(html.encode("latin-1"))
    assert paragraphs == [LONG]


def test_text_reads_naturally_aloud() -> None:
    # Real Wikipedia markup: inline links, reference superscripts and line breaks.
    html = (
        "<html><head><meta property='og:title' content='José María Arguedas - Wikipedia, la enciclopedia libre'>"
        "</head><body><main><h1>José María Arguedas</h1><p><b>José María Arguedas</b> (<a>Andahuaylas</a>, "
        "<a>Apurímac</a>, 1911) fue un <a>narrador</a>, poeta y antropólogo<sup class='reference'>[ 1 ]</sup>."
        "<br>Escribió «<i>Los ríos profundos</i>».[ 2 ]</p></main></body></html>"
    )
    title, paragraphs = extract_main_text(html)
    assert title == "José María Arguedas"
    assert paragraphs == [
        "José María Arguedas (Andahuaylas, Apurímac, 1911) fue un narrador, poeta y antropólogo. "
        "Escribió «Los ríos profundos»."
    ]


def test_page_without_text() -> None:
    assert extract_main_text("<html><body><video src='a.mp4'></video></body></html>") == ("", [])
