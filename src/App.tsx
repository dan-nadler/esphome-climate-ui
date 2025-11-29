import { useState } from "react";
import "./App.css";
import { Heatpump } from "./Heatpump";

function App() {
  const [count, setCount] = useState(0);

  return (
    <>
      <Heatpump deviceURL={"http://heatpump-basement.local"} deviceName="basement_heatpump" />
    </>
  );
}

export default App;
