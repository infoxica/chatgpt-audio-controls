# Windows-only regeneration of the fictional speech fixtures and reference word events.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
Add-Type -ReferencedAssemblies System.Speech -TypeDefinition @'
using System;
using System.IO;
using System.Speech.Synthesis;
using System.Globalization;
public static class WordFixture {
 public static void Render(string text,string path){
  using(var synth=new SpeechSynthesizer())
  using(var labels=new StreamWriter(path+".tsv")){
   synth.SpeakProgress+=(s,e)=>labels.WriteLine(e.AudioPosition.TotalSeconds.ToString("F3",CultureInfo.InvariantCulture)+"\t"+e.Text);
   synth.SetOutputToWaveFile(path);
   synth.Speak(text);
  }
 }
}
'@
$dest = Join-Path $PSScriptRoot '../../build/word-fixtures'
[void][IO.Directory]::CreateDirectory($dest)
$short='Take a quiet breath. Write one clear sentence. Take another breath and read it again.'
$segments=@(
 "Open the window and let the morning light into the room. Take a quiet breath before you begin.",
 "Put the blue notebook beside the lamp. You don't need a perfect opening line to write something useful.",
 "Pick up the green pencil and sketch one idea. Leave space between the lines for another thought.",
 "A little later, walk down to the garden gate. Listen for the birds before crossing the path.",
 "A friend left a folded map beside the door. Take a quiet breath and find the shortest route.",
 "Look for the wooden bridge near the water. The next turning leads to a small yellow house.",
 "Carry the empty basket into the kitchen. Choose an apple and a pear for the afternoon.",
 "On the shelf there is a letter from the library. Read the first paragraph and mark the date.",
 "Write a clear reply in your notebook. If the sentence feels crowded, break it into two shorter thoughts.",
 "Step away from the desk and stretch your hands. There is plenty of time to start again.",
 "Follow the trail past the willow tree. The bench beside the river is warm in the afternoon sun.",
 "Watch the light change on the surface of the water. Take a quiet breath and listen again.",
 "Before leaving, check the map one more time. The lane on the left returns to the village.",
 "Back at the desk, open the notebook to a fresh page. Write down something you noticed along the way.",
 "The following morning, return to the garden. Notice how the flowers have opened since the evening before.",
 "Put a glass of fresh water on the table. Open the curtains and listen for the familiar sound of footsteps.",
 "Read your notes from yesterday and find the detail that still feels surprising. It might be a color or a sound.",
 "Think of a question that you could ask a friend. Write the question, then leave a little space for their answer.",
 "Finish with one clear sentence about tomorrow. Close the notebook, turn off the lamp, and leave the pencil nearby."
)
foreach($name in @('short','long')){
 $text=if($name -eq 'short'){$short}else{$segments -join ' '}
 $file=Join-Path $dest "$name.wav"
 [WordFixture]::Render($text,$file)
 [IO.File]::WriteAllText((Join-Path $dest "$name.txt"),$text)
}
