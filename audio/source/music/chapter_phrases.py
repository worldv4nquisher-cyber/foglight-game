"""裂湾村 / 沉钟屿：每段八拍。旋律用 (段号, 段内偏移, MIDI, 力度, 时值[, dB])。"""


def B(phrase, offset=0):
    return 8 * (phrase - 1) + offset


def chords(*voicings):
    return [(i + 1, notes) for i, notes in enumerate(voicings)]


def bows(*lines):
    swell = [(0, .52), (.42, 1), (.8, .78), (1, .48)]
    return [(phrase, offset, key, .3, beats, min(2.3, beats * .35), swell, gain)
            for phrase, offset, key, beats, gain in lines]


def echo(phrase, start, notes, spacing, gain=0):
    return [(phrase, start + i * spacing, key, .25, 4.5 - i * .45, gain - i * 1.5)
            for i, key in enumerate(notes)]
