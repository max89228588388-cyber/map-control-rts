using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Collections.Generic;

// Original compass rose in polished brass and lapis enamel.
// Generate a multi-resolution PNG-backed Windows icon using GDI+.
static class IconMaker {
    static Color C(string hex) { return ColorTranslator.FromHtml("#" + hex); }
    static PointF Pt(double a, float r) {
        return new PointF((float)(128 + Math.Sin(a)*r), (float)(128 - Math.Cos(a)*r));
    }
    static byte[] Draw(int size) {
        using (var large = new Bitmap(768,768,PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(large)) {
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(3,3);
            using(var rim = new LinearGradientBrush(new Rectangle(0,0,256,256),C("fff2bc"),C("84501f"),72))
                g.FillEllipse(rim,3,3,250,250);
            using(var enamel = new LinearGradientBrush(new Rectangle(0,0,256,256),C("28597b"),C("081325"),66))
                g.FillEllipse(enamel,11,11,234,234);
            if(size>=32){
                using(var pen=new Pen(C("c2944b"),2f))g.DrawEllipse(pen,18,18,220,220);
                using(var pen=new Pen(C("96703a"),3f))g.DrawEllipse(pen,44,44,168,168);
                using(var pen=new Pen(C("fbd68b"),size>=64?2.45f:3.2f))
                    for(int i=0;i<48;i++){
                        if(i%6==0)continue;
                        var a=Math.PI*i/24;
                        g.DrawLine(pen,Pt(a,105),Pt(a,i%3==0?92:100));
                    }
            }
            var centre=Pt(0,0);
            for(int j=0;j<2;j++) for(int i=1-j;i<8;i+=2){
                double a=Math.PI*i/4;
                var tip=Pt(a,j==1?119:80);
                float r=size<32?42:34;
                var l=Pt(a-.72,r);
                var h=Pt(a+.72,r);
                using(var shade = new SolidBrush(C("101b2c")))
                    g.FillPolygon(shade,new[]{Pt(a, j==1?123:84),Pt(a-.77f,r+6),centre,Pt(a+.77f,r+6)});
                using(var bright=new SolidBrush(C(j==1?"fff3bb":"f7d488")))
                    g.FillPolygon(bright,new[]{centre,tip,l});
                using(var shade=new SolidBrush(C(j==1?"d29542":"a4692f")))
                    g.FillPolygon(shade,new[]{centre,h,tip});
            }
            using(var metal=new SolidBrush(C("7b4316")))g.FillEllipse(metal,110,110,36,36);
            using(var gem=new LinearGradientBrush(new Rectangle(113,113,30,30),C("ffffe0"),C("e6ad48"),65))
                g.FillEllipse(gem,113,113,30,30);
            using(var small=new Bitmap(size,size,PixelFormat.Format32bppArgb))
            using(var canvas=Graphics.FromImage(small))
            using(var bytes=new MemoryStream()){
                canvas.InterpolationMode=InterpolationMode.HighQualityBicubic;
                canvas.PixelOffsetMode=PixelOffsetMode.HighQuality;
                canvas.DrawImage(large,new Rectangle(0,0,size,size));
                small.Save(bytes,ImageFormat.Png);
                return bytes.ToArray();
            }
        }
    }
    static void Main(string[] args){
        var sizes=new[]{16,20,24,32,40,48,64,96,128,256};
        var images=new List<byte[]>();
        int offset=6+16*sizes.Length;
        using(var w=new BinaryWriter(File.Create(args[0]))){
            w.Write((short)0);w.Write((short)1);w.Write((short)sizes.Length);
            foreach(var size in sizes){
                var data=Draw(size);
                images.Add(data);
                w.Write((byte)size);w.Write((byte)size);w.Write((short)0);
                w.Write((short)1);w.Write((short)32);w.Write(data.Length);w.Write(offset);
                offset+=data.Length;
            }
            foreach(var bytes in images)w.Write(bytes);
        }
        File.WriteAllBytes(Path.ChangeExtension(args[0], ".png"),images[images.Count-1]);
    }
}
