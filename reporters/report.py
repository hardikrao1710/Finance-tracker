import json
import webbrowser
from datetime import datetime
from pathlib import Path

from jinja2 import Environment, FileSystemLoader


def generate(all_analyses: dict, default_month: str, output_dir: str, template_dir: str, open_browser: bool = True, recurring_data: list | None = None) -> str:
    """Generate a single interactive HTML dashboard covering all available months."""
    Path(output_dir).mkdir(parents=True, exist_ok=True)

    # Load Chart.js inline so the report works without internet / CDN access
    static_dir = Path(template_dir).parent / "static"
    chart_js = (static_dir / "chart.min.js").read_text(encoding="utf-8") if (static_dir / "chart.min.js").exists() else ""

    env = Environment(loader=FileSystemLoader(template_dir), autoescape=False)
    template = env.get_template("report.html")

    # Build the all-months trend series (all months, sorted)
    trend_all = [
        {
            "month": m,
            "label": datetime.strptime(m, "%Y-%m").strftime("%b '%y"),
            "income": a["income"],
            "expenditure": a["expenditure"],
        }
        for m, a in sorted(all_analyses.items())
    ]

    html = template.render(
        default_month=default_month,
        all_data_json=json.dumps(all_analyses, ensure_ascii=False),
        months_json=json.dumps(sorted(all_analyses.keys())),
        trend_all_json=json.dumps(trend_all),
        chart_js=chart_js,
        recurring_json=json.dumps(recurring_data or [], ensure_ascii=False),
    )

    out_path = Path(output_dir) / "dashboard.html"
    out_path.write_text(html, encoding="utf-8")

    if open_browser:
        webbrowser.open(f"file://{out_path.resolve()}")

    return str(out_path)
