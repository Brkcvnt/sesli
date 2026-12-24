package io.github.brkcvnt.sesli;

import android.app.Activity;
import android.media.*;
import android.os.Bundle;
import android.view.View;

public class TestPlayback extends Activity {
    AudioTrack tone;
    public void onCreate(Bundle state){
        super.onCreate(state);
        View view=new View(this){int frame;protected void onDraw(android.graphics.Canvas canvas){
            canvas.drawColor(android.graphics.Color.GREEN);
            android.graphics.Paint paint=new android.graphics.Paint();paint.setColor((frame++%2)==0?android.graphics.Color.RED:android.graphics.Color.BLUE);
            canvas.drawRect(0,0,100,100,paint);postInvalidateOnAnimation();
        }};setContentView(view);
        short[] pcm=new short[48000*2];
        for(int i=0;i<48000;i++)pcm[2*i]=pcm[2*i+1]=(short)(12000*Math.sin(2*Math.PI*440*i/48000));
        tone=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setAllowedCapturePolicy(AudioAttributes.ALLOW_CAPTURE_BY_ALL).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(48000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
            .setBufferSizeInBytes(pcm.length*2).setTransferMode(AudioTrack.MODE_STATIC).build();
        tone.write(pcm,0,pcm.length);tone.setLoopPoints(0,48000,-1);tone.play();
    }
    protected void onDestroy(){if(tone!=null){tone.stop();tone.release();}super.onDestroy();}
}
