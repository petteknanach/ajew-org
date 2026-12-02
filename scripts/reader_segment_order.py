def in_reading_order(segments, document):
    """Project opted-in printed order without changing stable indexes or stored offsets."""
    if document.get('segmentOrder') == 'source':
        return sorted(segments, key=lambda seg: (seg['sourcePart'], seg['sourceNumber']))
    return segments