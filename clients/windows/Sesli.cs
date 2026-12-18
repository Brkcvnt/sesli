using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
class Sesli {
 [STAThread] static void Main(string[] args){
 try{
 string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 string dir=Path.Combine(local,"Programs","Sesli");
 string target=Path.Combine(dir,"Sesli.exe");
 if(args.Length==1 && args[0]=="--version"){Environment.ExitCode=0;return;}
 if(!string.Equals(Assembly.GetExecutingAssembly().Location,target,StringComparison.OrdinalIgnoreCase)){
 Directory.CreateDirectory(dir);
 File.Copy(Assembly.GetExecutingAssembly().Location,target,true);
 Type shell=Type.GetTypeFromProgID("WScript.Shell");
 dynamic shortcuts=Activator.CreateInstance(shell);
 foreach(var folder in new[]{Environment.SpecialFolder.DesktopDirectory,Environment.SpecialFolder.Programs}){
 dynamic link=shortcuts.CreateShortcut(Path.Combine(Environment.GetFolderPath(folder),"Sesli.lnk"));
 link.TargetPath=target;link.Save();
 }
 }
 foreach(var root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),local}){
 string edge=Path.Combine(root,@"Microsoft\Edge\Application\msedge.exe");
 if(File.Exists(edge)){Process.Start(edge,"--app=https://sesli-brkcvnt.onrender.com/");return;}
 }
 MessageBox.Show("Microsoft Edge gerekli.","Sesli");
 }catch(Exception ex){MessageBox.Show(ex.Message,"Sesli");}
 }
}
