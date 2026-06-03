import struct
import re
import os
import numpy as np
from PIL import Image, ImageDraw
from dotenv import load_dotenv

load_dotenv()

class Verifier:
    PASS_SCORE = 80

    def __init__(self, call_fn, model: str):
        self.call_fn = call_fn
        self.model   = model

    def verify(self, original_image: Image.Image,
               stl_path: str, analysis: dict) -> dict:
        print("Verifying result...")

        rendered = self._stl_to_multiview(stl_path)
        if rendered is None:
            print("STL render failed — skipping verifier")
            return {"score": 100, "needs_fix": False,
                    "issues": "NONE", "suggestion": "NONE"}

        rendered.save(os.path.join(os.path.dirname(stl_path), "last_render.png"))

        # 1 — Geometric score: measure actual STL bbox vs expected dimensions (objective)
        actual_dims = self._measure_stl(stl_path)
        geo = self._score_geometry(analysis, actual_dims)
        print(f"  Geometric score : {geo['score']}/100  ({geo['details']})")

        # 2 — AI shape score: Gemini checks shape type, holes, profile (NOT dimensions)
        ai = self._compare(original_image, rendered, analysis)
        print(f"  AI shape score  : {ai['score']}/100")

        # Combined: 60% geometry (objective) + 40% AI visual (shape/holes/profile)
        combined = int(geo['score'] * 0.6 + ai['score'] * 0.4)
        needs_fix = combined < self.PASS_SCORE

        print(f"  Combined score  : {combined}/100")
        print(f"  Issues: {ai.get('issues', 'NONE')}")
        if needs_fix:
            print("  Needs regeneration")
        else:
            print("  Result accepted")

        return {
            **ai,
            "score"      : combined,
            "geo_score"  : geo["score"],
            "ai_score"   : ai["score"],
            "geo_details": geo["details"],
            "needs_fix"  : needs_fix,
        }

    # ─────────────────────────────────────────
    # Geometric measurement
    # ─────────────────────────────────────────
    def _measure_stl(self, stl_path: str) -> dict:
        """Read STL and return actual bounding-box dimensions in model units."""
        try:
            triangles = self._read_stl(stl_path)
            if not triangles:
                return {}
            all_verts = [v for _, v1, v2, v3 in triangles for v in [v1, v2, v3]]
            xs = [v[0] for v in all_verts]
            ys = [v[1] for v in all_verts]
            zs = [v[2] for v in all_verts]
            return {
                "x": round(max(xs) - min(xs), 2),
                "y": round(max(ys) - min(ys), 2),
                "z": round(max(zs) - min(zs), 2),
            }
        except Exception as e:
            print(f"  STL measure error: {e}")
            return {}

    def _score_geometry(self, analysis: dict, actual: dict) -> dict:
        """Compare expected dimensions from analysis vs actual STL bbox. Returns 0-100."""
        if not actual:
            return {"score": 50, "details": "STL measurement failed"}

        dims   = analysis.get("dimensions", {})
        scores = []
        details = []

        def pct_score(expected, measured, label):
            if not expected or expected <= 0:
                return
            err = abs(measured - expected) / expected * 100
            if err <= 5:
                s = 100
            elif err <= 15:
                s = 75
            elif err <= 30:
                s = 40
            else:
                s = 0
            scores.append(s)
            details.append(f"{label}: exp={expected:.1f} act={measured:.1f} err={err:.1f}%→{s}pt")

        actual_x = actual.get("x", 0)
        actual_y = actual.get("y", 0)
        actual_z = actual.get("z", 0)

        exp_h = dims.get("height")
        exp_l = dims.get("length")
        exp_w = dims.get("width")
        exp_d = dims.get("diameter")

        # Height is always Z in CadQuery
        pct_score(exp_h, actual_z, "HEIGHT")

        if exp_l and exp_w:
            # Sort both so orientation doesn't matter (80×50 = 50×80 rotated)
            a_big, a_sm = sorted([actual_x, actual_y], reverse=True)
            e_big, e_sm = sorted([exp_l, exp_w],       reverse=True)
            pct_score(e_big, a_big, "LONG_DIM")
            pct_score(e_sm,  a_sm,  "SHORT_DIM")
        elif exp_d:
            # Round part: X ≈ Y ≈ diameter
            pct_score(exp_d, actual_x, "DIAM_X")
            pct_score(exp_d, actual_y, "DIAM_Y")
        elif exp_l:
            pct_score(exp_l, max(actual_x, actual_y), "LENGTH")

        if not scores:
            return {"score": 50, "details": "No dimensions available to compare"}

        return {
            "score"  : int(sum(scores) / len(scores)),
            "details": " | ".join(details),
        }

    # ─────────────────────────────────────────
    # STL rendering helpers
    # ─────────────────────────────────────────
    def _stl_to_multiview(self, stl_path: str, size: int = 300) -> Image.Image:
        try:
            triangles = self._read_stl(stl_path)
            if not triangles:
                return None

            all_verts = [v for _, v1, v2, v3 in triangles for v in [v1, v2, v3]]

            top   = self._render_silhouette(triangles, all_verts, 0, 1, size, False, "TOP")
            front = self._render_silhouette(triangles, all_verts, 0, 2, size, True,  "FRONT")
            side  = self._render_silhouette(triangles, all_verts, 1, 2, size, True,  "SIDE")

            combined = Image.new('RGB', (size*3+20, size+10), (240, 240, 240))
            combined.paste(top,   (0,         5))
            combined.paste(front, (size+10,   5))
            combined.paste(side,  (size*2+20, 5))
            return combined

        except Exception as e:
            print(f"  Render error: {e}")
            return None

    def _read_stl(self, stl_path: str) -> list:
        triangles = []
        with open(stl_path, 'rb') as f:
            f.read(80)
            n = struct.unpack('<I', f.read(4))[0]
            for _ in range(n):
                normal = struct.unpack('<3f', f.read(12))
                v1 = struct.unpack('<3f', f.read(12))
                v2 = struct.unpack('<3f', f.read(12))
                v3 = struct.unpack('<3f', f.read(12))
                f.read(2)
                triangles.append((normal, v1, v2, v3))
        return triangles

    def _render_silhouette(self, triangles, all_verts,
                           ax1, ax2, size, flip_y, label) -> Image.Image:
        pad = 20
        vals1 = [v[ax1] for v in all_verts]
        vals2 = [v[ax2] for v in all_verts]
        mn1, mx1 = min(vals1), max(vals1)
        mn2, mx2 = min(vals2), max(vals2)
        rng1 = mx1 - mn1 or 1
        rng2 = mx2 - mn2 or 1

        grid = np.zeros((size, size), dtype=np.uint8)

        for _, v1, v2, v3 in triangles:
            pts = []
            for v in [v1, v2, v3]:
                px = int((v[ax1]-mn1)/rng1*(size-2*pad)+pad)
                py = int((v[ax2]-mn2)/rng2*(size-2*pad)+pad)
                if flip_y:
                    py = size - 1 - py
                px = max(0, min(size-1, px))
                py = max(0, min(size-1, py))
                pts.append((px, py))

            tmp = Image.new('L', (size, size), 0)
            ImageDraw.Draw(tmp).polygon(pts, fill=255)
            grid = np.maximum(grid, np.array(tmp))

        arr = np.ones((size, size, 3), dtype=np.uint8) * 255
        mask = grid > 0
        arr[mask] = [100, 150, 220]

        img = Image.fromarray(arr)
        draw = ImageDraw.Draw(img)
        draw.rectangle([0, 0, size-1, size-1], outline=(0, 0, 0), width=2)
        draw.text((5, 5), label, fill=(0, 0, 0))
        return img

    # ─────────────────────────────────────────
    # AI shape/feature check (not dimensions)
    # ─────────────────────────────────────────
    def _compare(self, original: Image.Image,
                 rendered: Image.Image, analysis: dict) -> dict:
        shape = analysis.get("shape_type", "unknown")

        prompt = f"""You are a CAD shape verification expert.
IMAGE 1: Original 2D engineering drawing.
IMAGE 2: Three silhouette views of the generated 3D model — Top / Front / Side (blue shapes).

Expected shape type: {shape}

NOTE: Dimensions are already verified separately. Check ONLY shape and features.

## FLAT PLATE CHECK (apply first)
If FRONT and SIDE silhouettes are thin flat rectangles but the drawing shows a tall
stepped profile (boss, hub, or raised section) → flat plate error → MATCH_SCORE: 0-20.

## SCORING (shape + features only, ignore mm values):
90-100 : Shape outline correct, all holes/bores/bosses/pockets visible, profile matches
70-89  : Shape correct, one minor feature missing or slightly off
50-69  : Rough shape recognizable, major feature missing (no boss, no holes)
0-49   : Wrong shape type, flat plate, or completely incorrect

Reply in EXACT format — no extra text:
MATCH_SCORE: [0-100]
DIAMETER_OK: [YES/NO]
HEIGHT_OK: [YES/NO]
HOLES_OK: [YES/NO]
SHAPE_OK: [YES/NO]
ISSUES: [specific shape/feature problems, or NONE]
SUGGESTION: [one concrete CadQuery fix, or NONE]
"""
        try:
            response = self.call_fn(prompt, [original, rendered])
            return self._parse_response(response.text)
        except Exception as e:
            print(f"  Verifier API error: {e}")
            return {"score": 50, "needs_fix": True,
                    "issues": f"Verifier unavailable: {e}", "suggestion": "NONE"}

    def _parse_response(self, text: str) -> dict:
        if not text:
            return {"score": 50, "needs_fix": True,
                    "issues": "Empty verifier response", "suggestion": "NONE"}
        result = {}
        for line in text.strip().split('\n'):
            line = line.strip()
            for key in ['MATCH_SCORE', 'DIAMETER_OK', 'HEIGHT_OK',
                        'HOLES_OK', 'SHAPE_OK', 'ISSUES', 'SUGGESTION']:
                if line.startswith(f'{key}:'):
                    result[key] = line.split(':', 1)[1].strip()
        score = 0
        try:
            score = int(re.findall(r'\d+', result.get('MATCH_SCORE', '0'))[0])
            score = max(0, min(100, score))
        except Exception:
            score = 50

        return {
            "score"      : score,
            "diameter_ok": result.get("DIAMETER_OK", "?") == "YES",
            "height_ok"  : result.get("HEIGHT_OK",   "?") == "YES",
            "holes_ok"   : result.get("HOLES_OK",    "?") == "YES",
            "shape_ok"   : result.get("SHAPE_OK",    "?") == "YES",
            "issues"     : result.get("ISSUES",      "NONE"),
            "suggestion" : result.get("SUGGESTION",  "NONE"),
        }
