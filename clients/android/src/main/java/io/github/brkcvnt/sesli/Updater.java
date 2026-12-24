package io.github.brkcvnt.sesli;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.provider.Settings;
import android.os.Build;
import android.os.SystemClock;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;

@SuppressWarnings("deprecation")
final class Updater {
    final Main main;
    volatile boolean closed;
    volatile HttpURLConnection connection;
    boolean busy;
    Updater(Main main){this.main=main;}
    String version() throws Exception {return main.getPackageManager().getPackageInfo(main.getPackageName(),0).versionName;}
    static boolean newer(String next,String current){
        if(next==null || current==null || !next.matches("\\d{1,6}\\.\\d{1,6}\\.\\d{1,6}") || !current.matches("\\d{1,6}\\.\\d{1,6}\\.\\d{1,6}"))return false;
        String[] a=next.split("\\."),b=current.split("\\.");
        for(int i=0;i<3;i++){int x=Integer.parseInt(a[i]),y=Integer.parseInt(b[i]);if(x!=y)return x>y;}return false;
    }
    HttpURLConnection open(String url) throws Exception {
        URL address=new URL(url);if(!"https".equals(address.getProtocol()))throw new IOException("HTTPS gerekli.");
        HttpURLConnection value=(HttpURLConnection)address.openConnection();connection=value;
        value.setConnectTimeout(15000);value.setReadTimeout(30000);
        if(closed)throw new IOException("Güncelleme iptal edildi.");
        if(value.getResponseCode()!=200)throw new IOException("Güncelleme sunucusuna ulaşılamadı.");
        return value;
    }
    void status(String message,boolean done){main.updateStatus(message,done);}
    void failed(Exception error){if(closed)return;main.runOnUiThread(()->{busy=false;status("Güncelleme kurulamadı: "+error.getMessage(),true);});}
    void install(){
        if(busy || closed || !main.visible)return;
        busy=true;
        new Thread(()->{
            try {
                HttpURLConnection request=open(main.origin+"/api/updates");
                JSONObject info;
                try(InputStream input=request.getInputStream();ByteArrayOutputStream text=new ByteArrayOutputStream()){
                    byte[] buffer=new byte[8192];int count;
                    while((count=input.read(buffer))!=-1){if(text.size()+count>1048576)throw new IOException("Geçersiz sürüm yanıtı.");text.write(buffer,0,count);}
                    info=new JSONObject(text.toString("UTF-8"));
                } finally {request.disconnect();}
                String next=info.getString("version");JSONObject asset=info.getJSONObject("assets").getJSONObject("android");
                String url=asset.getString("url"),hash=asset.getString("sha256");long size=asset.getLong("size");
                if(!next.matches("\\d{1,6}\\.\\d{1,6}\\.\\d{1,6}") || !url.equals("https://github.com/Brkcvnt/sesli/releases/download/v"+next+"/Sesli-Android.apk") || !hash.matches("[a-f0-9]{64}") || size<1 || size>536870912)throw new IOException("Geçersiz paket bilgisi.");
                if(!newer(next,version())){main.runOnUiThread(()->{busy=false;status("Uygulaman güncel.",true);});return;}
                main.runOnUiThread(()->{
                    if(closed || main.isFinishing())return;
                    new AlertDialog.Builder(main).setTitle("Sesli "+next).setMessage("Güncelleme indirilsin ve kurulum ekranı açılsın mı?")
                        .setPositiveButton("Güncelle",(dialog,which)->new Thread(()->download(url,hash,size)).start())
                        .setNegativeButton("Daha sonra",(dialog,which)->{busy=false;status("Güncelleme ertelendi.",true);})
                        .setOnCancelListener(dialog->{busy=false;status("Güncelleme ertelendi.",true);}).show();
                });
            } catch(Exception error){failed(error);}
        }).start();
    }
    void download(String url,String expected,long size){
        File directory=new File(main.getCacheDir(),"updates"),part=new File(directory,"Sesli.part.apk"),target=new File(directory,"Sesli.apk");
        try {
            if(!directory.isDirectory() && !directory.mkdirs())throw new IOException("Güncelleme klasörü açılamadı.");
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            HttpURLConnection request=open(url);long total=0,deadline=SystemClock.elapsedRealtime()+300000;int previous=-1;
            try(InputStream input=request.getInputStream();OutputStream output=new FileOutputStream(part)){
                byte[] buffer=new byte[65536];int count;
                while((count=input.read(buffer))!=-1){
                    total+=count;if(closed || total>size || SystemClock.elapsedRealtime()>deadline)throw new IOException("İndirme iptal edildi veya paket boyutu geçersiz.");
                    output.write(buffer,0,count);digest.update(buffer,0,count);
                    int percent=(int)(total*100/size);if(percent!=previous){previous=percent;status("Güncelleme indiriliyor · %"+percent,false);}
                }
            } finally {request.disconnect();}
            StringBuilder actual=new StringBuilder();for(byte value:digest.digest())actual.append(String.format("%02x",value&255));
            if(total!=size || !actual.toString().equals(expected))throw new IOException("Paket doğrulanamadı. Kurulum başlatılmadı.");
            PackageInfo incoming=main.getPackageManager().getPackageArchiveInfo(part.getAbsolutePath(),0);
            PackageInfo current=main.getPackageManager().getPackageInfo(main.getPackageName(),0);
            if(incoming==null || !main.getPackageName().equals(incoming.packageName) || !newer(incoming.versionName,current.versionName) ||
                (Build.VERSION.SDK_INT>=28?incoming.getLongVersionCode()<=current.getLongVersionCode():incoming.versionCode<=current.versionCode))throw new IOException("APK bu uygulamanın yeni sürümü değil.");
            if(target.exists() && !target.delete())throw new IOException("Önceki paket silinemedi.");
            if(!part.renameTo(target))throw new IOException("Paket hazırlanamadı.");
            main.runOnUiThread(this::openInstaller);
        } catch(Exception error){part.delete();failed(error);}
    }
    void openInstaller(){
        if(closed || main.isFinishing())return;
        try {
            if(!main.getPackageManager().canRequestPackageInstalls()){
                status("Sesli için uygulama yükleme iznini açıp geri dön.",false);
                main.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+main.getPackageName())),5);return;
            }
            Intent install=new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://"+main.getPackageName()+".updates/Sesli.apk"),"application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            main.startActivityForResult(install,6);status("Android kurulum ekranında güncellemeyi onayla.",false);
        } catch(Exception error){failed(error);}
    }
    void returned(int request){
        if(!busy)return;
        if(request==5){if(main.getPackageManager().canRequestPackageInstalls())openInstaller();else{busy=false;status("Yükleme izni verilmedi. Daha sonra tekrar deneyebilirsin.",true);}}
        if(request==6){busy=false;status("Kurulum ekranı kapandı. Güncellemeyi tekrar kontrol edebilirsin.",true);}
    }
    void close(){closed=true;HttpURLConnection active=connection;if(active!=null)active.disconnect();}
}
