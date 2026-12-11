"""Money advisor: builds a summary of the household's finances and asks the LLM (Groq)."""
from src.api.llm_client import chat
from src.finance import service as finance
from src.storage import finance as households

SYSTEM_PROMPT = """
Eres el asesor de dinero de Monster Finanzas, una app personal de una pareja.
Habla siempre en español, cercano y directo, sin sermonear. Máximo 5 frases salvo que te pidan más.
Basate ÚNICAMENTE en los datos que se te dan; no inventes cifras ni cuentas. Si faltan datos, dilo.
La app es nueva y los datos pueden estar incompletos (saldos iniciales a 0, ingresos sin cargar): si lo parece, dilo en vez de dramatizar. No es asesoramiento financiero profesional: da consejos prácticos de gasto y ahorro (recortar una
categoría, repartir lo que sobra, adelantarse a cobros próximos), no recomendaciones de inversión concretas.
""".strip()


def build_context(username: str) -> str:
    hid = households.household_of(username)
    d = finance.dashboard(hid)
    m, p = d["month"], d["prev_month"]
    eur = lambda v: f"{v:,.2f} €".replace(",", "X").replace(".", ",").replace("X", ".")
    lines = [f"=== Finanzas del hogar de {username} ===", f"Hoy: {d['today']}",
             f"Saldo total: {eur(d['balance'])} en {len(d['accounts'])} cuenta(s): "
             + ", ".join(f"{a['name']} ({a['kind']}) {eur(a['balance'])}" for a in d["accounts"]),
             f"\nESTE MES: gastado {eur(m['spent'])}, ingresos {eur(m['income'])}, ahorrado {eur(m['saved'])}",
             f"MES PASADO: gastado {eur(p['spent'])} en total; a estas alturas llevaba {eur(p['spent_same_period'])}",
             f"Gasto fijo mensual (suscripciones y cuotas): {eur(d['fixed_monthly'])}"]
    if d["by_category"]:
        lines.append("\nGASTO POR CATEGORÍA ESTE MES (presupuesto si lo hay):")
        for c in sorted(d["by_category"], key=lambda c: -c["spent"])[:12]:
            lines.append(f"  {c['name']}: {eur(c['spent'])}" + (f" de {eur(c['budget'])}" if c["budget"] else ""))
    if d["upcoming"]:
        lines.append("\nPRÓXIMOS COBROS (30 días): " + ", ".join(f"{s['name']} {eur(s['amount'])} el {s['next_date']}" for s in d["upcoming"]))
    if d["goals"]:
        lines.append("\nOBJETIVOS DE AHORRO: " + ", ".join(f"{g['name']} {eur(g['saved'])}/{eur(g['target'])}" for g in d["goals"]))
    if d["months"]:
        lines.append("\nÚLTIMOS MESES (gasto / ingresos): " + ", ".join(f"{x['month']}: {eur(x['spent'])} / {eur(x['income'])}" for x in d["months"]))
    return "\n".join(lines)


def insights(username: str) -> str:
    return chat(SYSTEM_PROMPT, f"{build_context(username)}\n\nAnaliza cómo voy este mes: qué va bien, dónde me paso "
                               "y un consejo concreto para lo que queda de mes.")


def answer_question(username: str, question: str) -> str:
    return chat(SYSTEM_PROMPT, f"{build_context(username)}\n\nPregunta del usuario: {question}")
