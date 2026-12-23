package io.github.brkcvnt.sesli;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public final class UpdateProvider extends ContentProvider {
    public boolean onCreate(){return true;}
    private File file(Uri uri) throws FileNotFoundException {
        if(!"/Sesli.apk".equals(uri.getPath()))throw new FileNotFoundException();
        return new File(getContext().getCacheDir(),"updates/Sesli.apk");
    }
    public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        if(!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(uri),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    public String getType(Uri uri){return "application/vnd.android.package-archive";}
    public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
        try {
            File apk=file(uri);String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
            MatrixCursor cursor=new MatrixCursor(columns);Object[] row=new Object[columns.length];
            for(int i=0;i<columns.length;i++)row[i]=OpenableColumns.DISPLAY_NAME.equals(columns[i])?"Sesli.apk":OpenableColumns.SIZE.equals(columns[i])?apk.length():null;
            cursor.addRow(row);return cursor;
        } catch(FileNotFoundException error){return null;}
    }
    public Uri insert(Uri uri,ContentValues values){throw new SecurityException();}
    public int update(Uri uri,ContentValues values,String where,String[] args){throw new SecurityException();}
    public int delete(Uri uri,String where,String[] args){throw new SecurityException();}
}
