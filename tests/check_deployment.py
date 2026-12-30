"""Check the public static build without executing code from the site."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import build_opener
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from public_release import NoRedirects, ORIGIN, package


def inspect_site():
    client = build_opener(NoRedirects)
    with TemporaryDirectory() as tmp:
        archive = Path(tmp) / "public.zip"
        package(archive)
        with ZipFile(archive) as bundle:
            for name in bundle.namelist():
                if "--full" not in sys.argv and name != "index.html":
                    continue
                url = ORIGIN + "/" + ("" if name == "index.html" else name)
                expected = bundle.read(name)
                with client.open(url, timeout=60) as response:
                    if response.status != 200 or response.read(len(expected) + 1) != expected:
                        raise ValueError(f"Published file differs from the release: {name}")
                    if name == "index.html":
                        headers = response.headers
                        if headers.get_content_type() != "text/html":
                            raise ValueError("Unexpected homepage type")
                        for key, value in {
                            "Strict-Transport-Security": "max-age=63072000",
                            "X-Content-Type-Options": "nosniff",
                            "Content-Security-Policy": "frame-ancestors 'self'",
                            "Referrer-Policy": "same-origin",
                        }.items():
                            if value not in headers.get(key, ""):
                                raise ValueError(f"Missing or changed {key}")
                print("Verified", name)


if __name__ == "__main__":
    inspect_site()
