"""Remove the local Blender file path from PNG renders for Git."""

import sys

PNG = b"\x89PNG\r\n\x1a\n"


def strip_render_path(data):
    if not data.startswith(PNG):
        return data

    output = bytearray(PNG)
    offset = len(PNG)
    while offset < len(data):
        length = int.from_bytes(data[offset : offset + 4], "big")
        # The length excludes the length field, chunk type and CRC.
        end = offset + 12 + length
        if length > 0x7FFFFFFF or end > len(data):
            raise ValueError(f"Invalid PNG chunk length at byte {offset}")
        if length < 5 or not data.startswith(b"tEXtFile\x00", offset + 4):
            output.extend(data[offset:end])
        offset = end
    return output


if __name__ == "__main__":
    sys.stdout.buffer.write(strip_render_path(sys.stdin.buffer.read()))
