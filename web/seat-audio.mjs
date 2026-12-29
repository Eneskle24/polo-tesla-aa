const CHANNEL = { FL: 0, FR: 1, RL: 2, RR: 3 };

export function connectSeatAudio(context, source, seatKey) {
  const channel = CHANNEL[seatKey] ?? CHANNEL.FL;
  const mono = context.createGain();
  mono.channelCount = 1;
  mono.channelCountMode = 'explicit';
  mono.channelInterpretation = 'speakers';
  source.connect(mono);
  const nodes = [mono];

  // WebView normally exposes two channels. Use distinct speaker channels only
  // when the output advertises the standard four-channel speaker layout.
  if (context.destination.maxChannelCount === 4) {
    try {
      context.destination.channelCount = 4;
    } catch {
      // Some devices advertise four channels but keep stereo fixed.
    }
  }
  if (context.destination.maxChannelCount === 4 && context.destination.channelCount === 4) {
    const output = context.createChannelMerger(4);
    mono.connect(output, 0, channel);
    output.connect(context.destination);
    nodes.push(output);
  } else {
    const pan = context.createStereoPanner();
    pan.pan.value = channel % 2 === 0 ? -1 : 1;
    nodes.push(pan);
    if (channel >= CHANNEL.RL) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2100;
      const level = context.createGain();
      level.gain.value = 0.83;
      const delay = context.createDelay(0.09);
      delay.delayTime.value = 0.024;
      const reflection = context.createGain();
      reflection.gain.value = 0.18;
      mono.connect(filter);
      filter.connect(level).connect(pan);
      filter.connect(delay).connect(reflection).connect(pan);
      nodes.push(filter, level, delay, reflection);
    } else {
      mono.connect(pan);
    }
    pan.connect(context.destination);
  }

  return { disconnect() {
    source.disconnect();
    for (const node of nodes) node.disconnect();
  } };
}
