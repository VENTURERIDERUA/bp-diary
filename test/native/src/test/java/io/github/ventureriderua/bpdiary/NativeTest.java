package io.github.ventureriderua.bpdiary;
import static org.junit.Assert.*;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.webkit.WebView;
import java.io.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {21, 24, 27}, manifest = Config.NONE)
public class NativeTest {
  static final String J = "{\"readings\":[],\"x\":\"Тиск\"}", AUTH = "io.github.ventureriderua.bpdiary.share";
  Context c() { return RuntimeEnvironment.application; }

  @Test public void storeSurvivesDamage() throws Exception {
    Store s = new Store(c());
    assertEquals("", s.load()); assertFalse(s.save("{bad")); assertTrue(s.save(J)); assertEquals(J, new Store(c()).load());
    assertTrue(new Store(c()).save(J.replace("Тиск", "new")));
    try (FileOutputStream o = new FileOutputStream(new File(c().getFilesDir(), "journal.json"))) { o.write("{\"read".getBytes()); }
    assertEquals("falls back to the previous copy", J, new Store(c()).load());
  }

  Intent shared(Activity a) { Intent ch = Shadows.shadowOf(a).getNextStartedActivity(); assertEquals(Intent.ACTION_CHOOSER, ch.getAction()); return ch.getParcelableExtra(Intent.EXTRA_INTENT); }
  String body(ShareProvider p, Uri u) throws Exception { byte[] b = new byte[40]; int n = new FileInputStream(p.openFile(u, "r").getFileDescriptor()).read(b); return new String(b, 0, n, "UTF-8"); }

  @Test public void activity() throws Exception {
    MainActivity a = Robolectric.setupActivity(MainActivity.class);
    WebView w = (WebView) ((android.view.ViewGroup) a.findViewById(android.R.id.content)).getChildAt(0);
    ShadowWebView sw = Shadows.shadowOf(w);
    assertEquals("file:///android_asset/index.html", sw.getLastLoadedUrl());
    assertTrue("no navigation", sw.getWebViewClient().shouldOverrideUrlLoading(w, "https://example.com"));
    MainActivity.Bridge b = (MainActivity.Bridge) sw.getJavascriptInterface("Native");
    assertTrue(b.save(J)); assertEquals(J, b.load()); b.bars(true); b.bars(false); b.isDark();
    b.saveFile("csv", "bp.csv", "text/csv", "data");
    ShadowActivity.IntentForResult r = Shadows.shadowOf(a).getNextStartedActivityForResult();
    assertEquals(Intent.ACTION_CREATE_DOCUMENT, r.intent.getAction()); assertEquals("bp.csv", r.intent.getStringExtra(Intent.EXTRA_TITLE));
    a.onActivityResult(1, Activity.RESULT_CANCELED, null);
    b.openFile(); assertEquals(Intent.ACTION_OPEN_DOCUMENT, Shadows.shadowOf(a).getNextStartedActivityForResult().intent.getAction());
    ShareProvider p = Robolectric.buildContentProvider(ShareProvider.class).create(AUTH).get();
    b.shareFile("bp.csv", "text/csv", "а;б", "Send"); Intent in = shared(a); Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM);
    assertTrue((in.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0); assertEquals(AUTH, u.getAuthority());
    android.database.Cursor q = p.query(u, null, null, null, null); q.moveToFirst(); assertEquals("bp.csv", q.getString(0)); assertEquals(5, q.getLong(1)); assertEquals("text/csv", p.getType(u)); assertEquals("а;б", body(p, u));
    b.sharePdf("bp.pdf", android.util.Base64.encodeToString("%PDF-1".getBytes(), android.util.Base64.NO_WRAP), "Share"); in = shared(a); u = in.getParcelableExtra(Intent.EXTRA_STREAM);
    assertEquals("application/pdf", in.getType()); assertEquals("application/pdf", p.getType(u)); assertNotNull(in.getClipData()); assertEquals("%PDF-1", body(p, u));
    try { p.openFile(Uri.parse("content://" + AUTH + "/..%2F..%2Ffiles%2Fjournal.json"), "r"); fail(); } catch (FileNotFoundException ok) { }
    a.onConfigurationChanged(a.getResources().getConfiguration()); a.onBackPressed();
  }
}
