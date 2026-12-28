package com.hkmahjong.lab;

import android.content.res.AssetManager;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Lightweight zero-dependency LAN HTTP + RFC 6455 WebSocket server (port 8765)
 * plus UDP LAN room discovery beacon/scanner (port 8766).
 */
public class LanRoomServer {
    public static final int HTTP_WS_PORT = 8765;
    public static final int DISCOVERY_PORT = 8766;
    private static final String WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_CONCURRENT_CONNS = 16;
    private static final int HTTP_READ_TIMEOUT_MS = 10_000;
    private static final int MAX_HEADER_LINE_BYTES = 4096;
    private static final int MAX_HTTP_HEADERS = 32;
    private static final int MAX_DISCOVERED_ROOMS = 32;

    public interface Listener {
        void onClientMessage(String clientId, String message);
        void onClientDisconnected(String clientId);
        void onRoomsDiscovered(String roomsJson);
    }

    private final AssetManager assets;
    private final Listener listener;
    private final ConcurrentHashMap<String, WsClient> clients = new ConcurrentHashMap<>();
    private final AtomicInteger nextClientId = new AtomicInteger(1);
    private final AtomicInteger activeConns = new AtomicInteger(0);
    private volatile java.util.concurrent.ExecutorService connPool;

    private volatile boolean hosting = false;
    private volatile ServerSocket serverSocket;
    private volatile String beaconRoomName = "麻雀房";
    private volatile String beaconHostName = "房主";
    private volatile String beaconVariant = "hk";
    private volatile int beaconPlayers = 1;
    private volatile int beaconMaxPlayers = 4;

    private volatile boolean scanning = false;
    private volatile DatagramSocket scanSocket;
    private final ConcurrentHashMap<String, DiscoveredRoom> discovered = new ConcurrentHashMap<>();

    private static class DiscoveredRoom {
        final String ip;
        final JSONObject data;
        long lastSeenMs;

        DiscoveredRoom(String ip, JSONObject data, long now) {
            this.ip = ip;
            this.data = data;
            this.lastSeenMs = now;
        }
    }

    private static class WsClient {
        final String id;
        final Socket socket;
        final OutputStream out;

        WsClient(String id, Socket socket, OutputStream out) {
            this.id = id;
            this.socket = socket;
            this.out = out;
        }

        synchronized void sendText(String text) throws IOException {
            byte[] payload = text.getBytes(StandardCharsets.UTF_8);
            int len = payload.length;
            out.write(0x81); // FIN + text frame
            if (len < 126) {
                out.write(len);
            } else if (len < 65536) {
                out.write(126);
                out.write((len >> 8) & 0xFF);
                out.write(len & 0xFF);
            } else {
                out.write(127);
                for (int i = 7; i >= 0; i--) {
                    out.write((int) (((long) len >> (8 * i)) & 0xFF));
                }
            }
            out.write(payload);
            out.flush();
        }

        void closeQuietly() {
            try {
                socket.close();
            } catch (Exception ignored) {}
        }
    }

    public LanRoomServer(AssetManager assets, Listener listener) {
        this.assets = assets;
        this.listener = listener;
    }

    private static boolean isPrivateLanIpv4(String ip) {
        if (ip == null) return false;
        if ("127.0.0.1".equals(ip) || ip.startsWith("192.168.") || ip.startsWith("10.")) {
            return true;
        }
        if (ip.startsWith("172.")) {
            String[] parts = ip.split("\\.");
            if (parts.length == 4) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {
                    return false;
                }
            }
        }
        return false;
    }

    private static boolean isTrustedLanWsOrigin(String origin) {
        if (origin == null || origin.isEmpty()) return true; // native non-browser WebSocket clients
        if ("null".equalsIgnoreCase(origin)) return false;
        if ("https://appassets.local".equalsIgnoreCase(origin)
                || "hkmahjong://appassets.local".equalsIgnoreCase(origin)) {
            return true;
        }
        try {
            java.net.URI uri = new java.net.URI(origin);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                    && host != null
                    && ("localhost".equalsIgnoreCase(host) || isPrivateLanIpv4(host))) {
                return true;
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    public static String getLocalIpv4() {
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            String fallback = null;
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback()) continue;
                Enumeration<InetAddress> addrs = iface.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip == null) continue;
                        if (ip.startsWith("192.168.") || ip.startsWith("10.")) {
                            return ip;
                        }
                        if (fallback == null) fallback = ip;
                    }
                }
            }
            if (fallback != null) return fallback;
        } catch (Exception ignored) {}
        return "127.0.0.1";
    }

    public synchronized String startHost(String roomName, String hostName, String variant, int maxPlayers) {
        updateBeacon(roomName, hostName, variant, 1, maxPlayers);
        if (hosting) {
            return getLocalIpv4();
        }
        try {
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            serverSocket.bind(new InetSocketAddress(HTTP_WS_PORT));
            connPool = java.util.concurrent.Executors.newFixedThreadPool(MAX_CONCURRENT_CONNS);
            hosting = true;

            Thread acceptThread = new Thread(this::acceptLoop, "LanAccept");
            acceptThread.setDaemon(true);
            acceptThread.start();

            Thread beaconThread = new Thread(this::beaconLoop, "LanBeacon");
            beaconThread.setDaemon(true);
            beaconThread.start();

            return getLocalIpv4();
        } catch (Exception e) {
            stopHost();
            return "";
        }
    }

    public void updateBeacon(String roomName, String hostName, String variant, int players, int maxPlayers) {
        if (roomName != null && !roomName.isEmpty()) this.beaconRoomName = roomName;
        if (hostName != null && !hostName.isEmpty()) this.beaconHostName = hostName;
        if (variant != null && !variant.isEmpty()) this.beaconVariant = variant;
        this.beaconPlayers = players;
        this.beaconMaxPlayers = maxPlayers;
    }

    public synchronized void stopHost() {
        hosting = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (Exception ignored) {}
            serverSocket = null;
        }
        if (connPool != null) {
            connPool.shutdownNow();
            connPool = null;
        }
        for (WsClient c : clients.values()) {
            c.closeQuietly();
        }
        clients.clear();
    }

    public void sendToClient(String clientId, String text) {
        WsClient c = clients.get(clientId);
        if (c == null) return;
        try {
            c.sendText(text);
        } catch (Exception e) {
            clients.remove(clientId);
            c.closeQuietly();
            listener.onClientDisconnected(clientId);
        }
    }

    public void broadcast(String text) {
        for (Map.Entry<String, WsClient> entry : clients.entrySet()) {
            try {
                entry.getValue().sendText(text);
            } catch (Exception e) {
                clients.remove(entry.getKey());
                entry.getValue().closeQuietly();
                listener.onClientDisconnected(entry.getKey());
            }
        }
    }

    public synchronized void startScan() {
        if (scanning) return;
        scanning = true;
        discovered.clear();
        Thread t = new Thread(this::scanLoop, "LanScan");
        t.setDaemon(true);
        t.start();
    }

    public synchronized void stopScan() {
        scanning = false;
        if (scanSocket != null) {
            try {
                scanSocket.close();
            } catch (Exception ignored) {}
            scanSocket = null;
        }
    }

    private void beaconLoop() {
        DatagramSocket ds = null;
        try {
            ds = new DatagramSocket();
            ds.setBroadcast(true);
            InetAddress bcast = InetAddress.getByName("255.255.255.255");
            while (hosting) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("magic", "WODUKZI_LAN");
                    obj.put("roomName", beaconRoomName);
                    obj.put("hostName", beaconHostName);
                    obj.put("variant", beaconVariant);
                    obj.put("players", beaconPlayers);
                    obj.put("maxPlayers", beaconMaxPlayers);
                    obj.put("ip", getLocalIpv4());
                    obj.put("port", HTTP_WS_PORT);
                    byte[] data = obj.toString().getBytes(StandardCharsets.UTF_8);
                    DatagramPacket pkt = new DatagramPacket(data, data.length, bcast, DISCOVERY_PORT);
                    ds.send(pkt);
                } catch (Exception ignored) {}
                Thread.sleep(1500);
            }
        } catch (Exception ignored) {
        } finally {
            if (ds != null) ds.close();
        }
    }

    private void scanLoop() {
        try {
            scanSocket = new DatagramSocket(null);
            scanSocket.setReuseAddress(true);
            scanSocket.bind(new InetSocketAddress(DISCOVERY_PORT));
            scanSocket.setSoTimeout(1500);
            byte[] buf = new byte[2048];
            while (scanning) {
                try {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    scanSocket.receive(pkt);
                    String sourceIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : null;
                    if (!isPrivateLanIpv4(sourceIp)) continue;
                    String str = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                    JSONObject obj = new JSONObject(str);
                    if ("WODUKZI_LAN".equals(obj.optString("magic"))) {
                        if (!discovered.containsKey(sourceIp) && discovered.size() >= MAX_DISCOVERED_ROOMS) {
                            continue;
                        }
                        // Security: always bind room IP to verified UDP source address and canonical LAN port
                        JSONObject sanitized = new JSONObject();
                        sanitized.put("roomName", obj.optString("roomName", "麻雀房").substring(0, Math.min(32, obj.optString("roomName", "麻雀房").length())));
                        sanitized.put("hostName", obj.optString("hostName", "房主").substring(0, Math.min(24, obj.optString("hostName", "房主").length())));
                        sanitized.put("variant", obj.optString("variant", "hk"));
                        sanitized.put("players", Math.max(1, Math.min(4, obj.optInt("players", 1))));
                        sanitized.put("maxPlayers", Math.max(2, Math.min(4, obj.optInt("maxPlayers", 4))));
                        sanitized.put("ip", sourceIp);
                        sanitized.put("port", HTTP_WS_PORT);
                        discovered.put(sourceIp, new DiscoveredRoom(sourceIp, sanitized, System.currentTimeMillis()));
                        emitDiscovered();
                    }
                } catch (java.net.SocketTimeoutException te) {
                    pruneAndEmit();
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            stopScan();
        }
    }

    private void pruneAndEmit() {
        long now = System.currentTimeMillis();
        boolean changed = false;
        Iterator<Map.Entry<String, DiscoveredRoom>> it = discovered.entrySet().iterator();
        while (it.hasNext()) {
            if (now - it.next().getValue().lastSeenMs > 5500) {
                it.remove();
                changed = true;
            }
        }
        if (changed) emitDiscovered();
    }

    private void emitDiscovered() {
        JSONArray arr = new JSONArray();
        for (DiscoveredRoom r : discovered.values()) {
            arr.put(r.data);
        }
        listener.onRoomsDiscovered(arr.toString());
    }

    private void acceptLoop() {
        while (hosting) {
            try {
                Socket sock = serverSocket.accept();
                java.util.concurrent.ExecutorService pool = connPool;
                if (pool == null || activeConns.get() >= MAX_CONCURRENT_CONNS) {
                    try {
                        sock.close();
                    } catch (Exception ignored) {}
                    continue;
                }
                activeConns.incrementAndGet();
                pool.execute(() -> {
                    try {
                        handleConnection(sock);
                    } finally {
                        activeConns.decrementAndGet();
                    }
                });
            } catch (Exception e) {
                if (!hosting) break;
            }
        }
    }

    private void handleConnection(Socket sock) {
        try {
            sock.setTcpNoDelay(true);
            sock.setSoTimeout(HTTP_READ_TIMEOUT_MS);
            BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
            OutputStream out = new BufferedOutputStream(sock.getOutputStream());

            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) {
                sock.close();
                return;
            }
            String[] parts = requestLine.split(" ");
            String rawPath = parts.length >= 2 ? parts[1] : "/";
            int qIdx = rawPath.indexOf('?');
            String path = qIdx >= 0 ? rawPath.substring(0, qIdx) : rawPath;

            String wsKey = null;
            String origin = null;
            String line;
            int headerCount = 0;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                headerCount += 1;
                if (headerCount > MAX_HTTP_HEADERS) {
                    writeSimpleHttp(out, "431 Request Header Fields Too Large", "text/plain",
                            "Too Many Headers".getBytes(StandardCharsets.UTF_8));
                    sock.close();
                    return;
                }
                int colon = line.indexOf(':');
                if (colon > 0) {
                    String k = line.substring(0, colon).trim().toLowerCase();
                    String v = line.substring(colon + 1).trim();
                    if ("sec-websocket-key".equals(k)) {
                        wsKey = v;
                    } else if ("origin".equals(k)) {
                        origin = v;
                    }
                }
            }

            if ("/ws".equals(path) && wsKey != null) {
                if (!isTrustedLanWsOrigin(origin)) {
                    writeSimpleHttp(out, "403 Forbidden", "text/plain", "Forbidden Origin".getBytes(StandardCharsets.UTF_8));
                    sock.close();
                    return;
                }
                sock.setSoTimeout(0); // Clear HTTP header timeout once upgraded to persistent WebSocket
                handleWebSocket(sock, in, out, wsKey);
            } else {
                handleHttpAsset(path, out);
                sock.close();
            }
        } catch (Exception e) {
            try {
                sock.close();
            } catch (Exception ignored) {}
        }
    }

    private void handleWebSocket(Socket sock, InputStream in, OutputStream out, String wsKey) throws Exception {
        MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
        byte[] hash = sha1.digest((wsKey + WS_MAGIC).getBytes(StandardCharsets.UTF_8));
        String accept = Base64.encodeToString(hash, Base64.NO_WRAP);

        String resp = "HTTP/1.1 101 Switching Protocols\r\n"
                + "Upgrade: websocket\r\n"
                + "Connection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
        out.write(resp.getBytes(StandardCharsets.UTF_8));
        out.flush();

        String clientId = "c" + nextClientId.getAndIncrement();
        WsClient client = new WsClient(clientId, sock, out);
        clients.put(clientId, client);

        try {
            while (hosting && !sock.isClosed()) {
                String msg = readWsFrame(in, client);
                if (msg == null) break;
                if (!msg.isEmpty()) {
                    listener.onClientMessage(clientId, msg);
                }
            }
        } finally {
            clients.remove(clientId);
            client.closeQuietly();
            listener.onClientDisconnected(clientId);
        }
    }

    private String readWsFrame(InputStream in, WsClient client) throws IOException {
        int b0 = in.read();
        if (b0 < 0) return null;
        int opcode = b0 & 0x0F;
        if (opcode == 0x8) return null; // Close frame

        int b1 = in.read();
        if (b1 < 0) return null;
        boolean masked = (b1 & 0x80) != 0;
        long len = b1 & 0x7F;
        if (len == 126) {
            int h = in.read();
            int l = in.read();
            if (h < 0 || l < 0) return null;
            len = ((h & 0xFF) << 8) | (l & 0xFF);
        } else if (len == 127) {
            len = 0;
            for (int i = 0; i < 8; i++) {
                int x = in.read();
                if (x < 0) return null;
                len = (len << 8) | (x & 0xFF);
            }
        }
        if (len > 256 * 1024) return null;

        byte[] mask = new byte[4];
        if (masked) {
            readFully(in, mask);
        }
        byte[] payload = new byte[(int) len];
        readFully(in, payload);
        if (masked) {
            for (int i = 0; i < payload.length; i++) {
                payload[i] = (byte) (payload[i] ^ mask[i % 4]);
            }
        }
        if (opcode == 0x9) {
            // Ping -> send Pong
            synchronized (client) {
                client.out.write(0x8A);
                client.out.write(0);
                client.out.flush();
            }
            return "";
        }
        if (opcode == 0x1 || opcode == 0x0) {
            return new String(payload, StandardCharsets.UTF_8);
        }
        return "";
    }

    private void handleHttpAsset(String path, OutputStream out) throws IOException {
        if ("/".equals(path) || path.isEmpty()) path = "/index.html";
        if (!path.startsWith("/") || path.contains("..") || path.contains("\\")
                || !path.matches("^/[a-zA-Z0-9/_.-]{1,160}$")) {
            writeSimpleHttp(out, "403 Forbidden", "text/plain", "Forbidden".getBytes(StandardCharsets.UTF_8));
            return;
        }
        String assetPath = "web" + path;
        try (InputStream is = assets.open(assetPath)) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            byte[] body = bos.toByteArray();
            String mime = guessMime(path);
            String hdr = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: " + mime + "\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "X-Content-Type-Options: nosniff\r\n"
                    + "X-Frame-Options: DENY\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(hdr.getBytes(StandardCharsets.UTF_8));
            out.write(body);
            out.flush();
        } catch (IOException e) {
            writeSimpleHttp(out, "404 Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
        }
    }

    private static void writeSimpleHttp(OutputStream out, String status, String mime, byte[] body) throws IOException {
        String hdr = "HTTP/1.1 " + status + "\r\nContent-Type: " + mime
                + "\r\nContent-Length: " + body.length
                + "\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private static String guessMime(String path) {
        if (path.endsWith(".html")) return "text/html; charset=utf-8";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (path.endsWith(".css")) return "text/css; charset=utf-8";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        if (path.endsWith(".json") || path.endsWith(".webmanifest")) return "application/json; charset=utf-8";
        return "application/octet-stream";
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') {
                if (bos.size() >= MAX_HEADER_LINE_BYTES) {
                    throw new IOException("Header line too long");
                }
                bos.write(b);
            }
        }
        if (b == -1 && bos.size() == 0) return null;
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void readFully(InputStream in, byte[] buf) throws IOException {
        int off = 0;
        while (off < buf.length) {
            int r = in.read(buf, off, buf.length - off);
            if (r < 0) throw new IOException("EOF");
            off += r;
        }
    }
}
