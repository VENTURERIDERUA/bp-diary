package io.github.ventureriderua.bpdiary;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** The diary in the private folder of the app. Writes are atomic; a copy from the previous run lies next to it. */
final class Store {
    private final AtomicFile main;
    private final AtomicFile previous;
    private boolean rotated;

    Store(Context c) {
        main = new AtomicFile(new File(c.getFilesDir(), "journal.json"));
        previous = new AtomicFile(new File(c.getFilesDir(), "journal.prev.json"));
    }

    synchronized String load() {
        String text = read(main);
        if (valid(text)) return text;
        String old = read(previous);
        if (valid(old)) return old;
        return text == null ? "" : text;
    }

    synchronized boolean save(String json) {
        if (!valid(json)) return false;
        if (!rotated) {
            String old = read(main);
            if (valid(old)) write(previous, old);
            rotated = true;
        }
        return write(main, json);
    }

    private static boolean valid(String s) {
        if (s == null || s.isEmpty()) return false;
        try {
            return new JSONObject(s).has("readings");
        } catch (JSONException e) {
            return false;
        }
    }

    private static String read(AtomicFile f) {
        try {
            return new String(f.readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    private static boolean write(AtomicFile f, String s) {
        FileOutputStream out = null;
        try {
            out = f.startWrite();
            out.write(s.getBytes(StandardCharsets.UTF_8));
            f.finishWrite(out);
            return true;
        } catch (IOException e) {
            if (out != null) f.failWrite(out);
            return false;
        }
    }
}
