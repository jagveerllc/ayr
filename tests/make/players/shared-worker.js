onconnect = ({ ports }) => (ports[0].onmessage = () => ports[0].postMessage('yes'));
