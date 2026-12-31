"""Makes the pictures, sounds and films with hidden details for the tests of SEC-23.

    python3 tests/make/details/make.py    # needs Pillow and ffmpeg

Programs write such details in their own way, so real programs wrote these: Pillow 13.0 and ffmpeg 6.1. Other versions make other
bytes, so the files are kept here. The person, the paths and the serial number are made up. The place is in the middle of the Pacific.
"""

import io
import pathlib
import struct
import subprocess
import tempfile

from PIL import Image, ImageCms, PngImagePlugin

HERE = pathlib.Path(__file__).parent
NAME = "Jane Example"
SERIAL = "EX-0012345"
MAC = "/Users/janeexample/Desktop/trip.psd"
LINUX = "/home/janeexample/Drawings/trip.svg"
WINDOWS = "C:\\Users\\janeexample\\Desktop\\trip.gif"
ISO_6709 = "-48.8767-123.3933/"

PICTURE = Image.new("RGB", (16, 8), (90, 120, 150))
PICTURE.paste((200, 90, 60), (0, 0, 8, 8))


def exif(place=True, name=NAME, serial=SERIAL):
    """What a camera writes, with a picture that lies on its side."""
    data = Image.Exif()
    data[0x010F] = "Example Cameras"
    data[0x0110] = "Model 1"
    data[0x0112] = 6
    if name:
        data[0x013B] = name
    if serial:
        data.get_ifd(0x8769)[0xA431] = serial
    if place:
        data.get_ifd(0x8825).update({1: "S", 2: (48.0, 52.0, 36.0), 3: "W", 4: (123.0, 23.0, 36.0)})
    return data


def xmp(*lines):
    names = {
        "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
        "dc": "http://purl.org/dc/elements/1.1/",
        "exif": "http://ns.adobe.com/exif/1.0/",
        "aux": "http://ns.adobe.com/exif/1.0/aux/",
        "photoshop": "http://ns.adobe.com/photoshop/1.0/",
        "Iptc4xmpExt": "http://iptc.org/std/Iptc4xmpExt/2008-02-29/",
    }
    spaces = " ".join(f'xmlns:{prefix}="{address}"' for prefix, address in names.items())
    text = "\n".join(
        [
            '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>',
            f'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF {spaces}><rdf:Description rdf:about="">',
            *lines,
            "</rdf:Description></rdf:RDF></x:xmpmeta>",
            '<?xpacket end="w"?>',
        ]
    )
    return text.encode()


def iptc(*fields):
    """The older form that press photographers use, in the segment APP13."""
    data = b"".join(struct.pack(">BBBH", 0x1C, 2, number, len(text)) + text.encode() for number, text in fields)
    block = b"8BIM\x04\x04\0\0" + struct.pack(">I", len(data)) + data + b"\0" * (len(data) % 2)
    body = b"Photoshop 3.0\0" + block
    return b"\xff\xed" + struct.pack(">H", len(body) + 2) + body


def colours():
    """The profile sRGB, made at the same time each time."""
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    return profile[:24] + struct.pack(">6H", 2026, 1, 1, 0, 0, 0) + profile[36:]


def save(name, form, picture=PICTURE, **more):
    into = io.BytesIO()
    picture.save(into, form, **more)
    (HERE / name).write_bytes(into.getvalue())


def ffmpeg(name, *arguments):
    exact = ["-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", *arguments, *exact, str(HERE / name)], check=True)


def pictures():
    save("exif.jpg", "JPEG", exif=exif())
    save(
        "xmp.jpg",
        "JPEG",
        xmp=xmp(
            f"<dc:creator><rdf:Seq><rdf:li>{NAME}</rdf:li></rdf:Seq></dc:creator>",
            "<exif:GPSLatitude>48,52.6S</exif:GPSLatitude><exif:GPSLongitude>123,23.6W</exif:GPSLongitude>",
            f"<aux:SerialNumber>{SERIAL}</aux:SerialNumber>",
            f"<photoshop:DocumentAncestors><rdf:Bag><rdf:li>{MAC}</rdf:li></rdf:Bag></photoshop:DocumentAncestors>",
        ),
    )
    save("iptc.jpg", "JPEG")  # It begins with two bytes and the 18 of JFIF.
    plain = (HERE / "iptc.jpg").read_bytes()
    (HERE / "iptc.jpg").write_bytes(plain[:20] + iptc((80, NAME), (90, "Exampleton")) + plain[20:])

    texts = PngImagePlugin.PngInfo()
    texts.add_text("Author", NAME)
    texts.add_text("Source", MAC)
    save("texts.png", "PNG", pnginfo=texts, exif=exif(name=None, serial=None))
    save("exif.webp", "WEBP", lossless=True, exif=exif())
    save("exif.avif", "AVIF", quality=60, exif=exif())
    save("comment.gif", "GIF", PICTURE.convert("P"), comment=f"{NAME}, {WINDOWS}".encode())

    # Nothing that somebody would hide: how to turn it, its colours, the kind of camera, and that a model made it.
    kind = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
    save(
        "nothing.jpg",
        "JPEG",
        exif=exif(place=False, name=None, serial=None),
        icc_profile=colours(),
        xmp=xmp(f"<Iptc4xmpExt:DigitalSourceType>{kind}</Iptc4xmpExt:DigitalSourceType>"),
    )
    save("creator.jpg", "JPEG", exif=exif(place=False, name="The test collection", serial=None))


def sounds_and_films():
    tone = ["-f", "lavfi", "-i", "sine=440:duration=0.2:sample_rate=16000"]
    film = ["-f", "lavfi", "-i", "testsrc=size=32x32:rate=5:duration=0.4"]
    who = ["-metadata", f"artist={NAME}"]
    ffmpeg("tags.mp3", *tone, *who, "-metadata", f"comment={MAC}", "-b:a", "16k")
    ffmpeg("info.wav", *tone, *who, "-metadata", f"comment={WINDOWS}", "-c:a", "pcm_u8", "-ar", "8000")
    ffmpeg("comments.ogg", *tone, *who, "-metadata", f"LOCATION={ISO_6709}", "-c:a", "libopus", "-b:a", "8k")
    h264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p"]
    ffmpeg("place.mp4", *film, *who, "-metadata", f"location={ISO_6709}", *h264)
    ffmpeg(
        "phone.mp4",
        *film,
        "-metadata",
        f"com.apple.quicktime.location.ISO6709={ISO_6709}",
        "-metadata",
        f"com.apple.quicktime.author={NAME}",
        *h264,
        "-movflags",
        "+use_metadata_tags+faststart",
    )
    ffmpeg("tags.webm", *film, *who, "-metadata", f"comment={LINUX}", "-c:v", "libvpx", "-b:v", "20k")


if __name__ == "__main__":
    pictures()
    sounds_and_films()
