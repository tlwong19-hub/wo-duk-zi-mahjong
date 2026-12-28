package com.hkmahjong.lab;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Minimal private ContentProvider allowing the system Camera app to write a temporary
 * capture JPEG into this app's cache directory without requiring any external storage permission.
 */
public class PhotoProvider extends ContentProvider {
    public static final String AUTHORITY = "com.hkmahjong.lab.photoprovider";

    public static Uri captureUri() {
        return Uri.parse("content://" + AUTHORITY + "/capture.jpg");
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (uri == null || !"/capture.jpg".equals(uri.getPath())) {
            throw new FileNotFoundException("Invalid URI");
        }
        File f = new File(getContext().getCacheDir(), "capture.jpg");
        int access;
        if ("r".equals(mode)) {
            access = ParcelFileDescriptor.MODE_READ_ONLY;
        } else if ("w".equals(mode) || "wt".equals(mode) || "rw".equals(mode)) {
            access = ParcelFileDescriptor.MODE_READ_WRITE
                    | ParcelFileDescriptor.MODE_CREATE
                    | ParcelFileDescriptor.MODE_TRUNCATE;
        } else {
            throw new SecurityException("Unsupported file mode");
        }
        return ParcelFileDescriptor.open(f, access);
    }

    @Override
    public String getType(Uri uri) {
        return "image/jpeg";
    }

    @Override
    public Cursor query(Uri u, String[] p, String s, String[] sa, String so) {
        return null;
    }

    @Override
    public Uri insert(Uri u, ContentValues v) {
        return null;
    }

    @Override
    public int delete(Uri u, String s, String[] sa) {
        return 0;
    }

    @Override
    public int update(Uri u, ContentValues v, String s, String[] sa) {
        return 0;
    }
}
